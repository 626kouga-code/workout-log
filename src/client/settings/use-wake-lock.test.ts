import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLocalSettings } from "./settings-store";
import { useWakeLock } from "./use-wake-lock";

/** navigator.wakeLock の代わり。request のたびに解放できる「鍵」を返す */
function fakeWakeLock() {
  const sentinels: (EventTarget & {
    released: boolean;
    release: () => Promise<void>;
  })[] = [];
  const request = vi.fn(async () => {
    const target = new EventTarget();
    const sentinel = Object.assign(target, {
      released: false,
      release: vi.fn(async () => {
        if (sentinel.released) return;
        sentinel.released = true;
        target.dispatchEvent(new Event("release"));
      }),
    });
    sentinels.push(sentinel);
    return sentinel;
  });
  return { request, sentinels };
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("記録中に画面を消さない（useWakeLock）", () => {
  let wakeLock: ReturnType<typeof fakeWakeLock>;

  beforeEach(() => {
    localStorage.clear();
    wakeLock = fakeWakeLock();
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request: wakeLock.request },
    });
    setVisibility("visible");
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "wakeLock");
  });

  it("記録中なら画面のスリープを止め、記録が終わったら解放する", async () => {
    const { rerender } = renderHook(({ active }) => useWakeLock(active), {
      initialProps: { active: true },
    });
    await waitFor(() =>
      expect(wakeLock.request).toHaveBeenCalledWith("screen"),
    );

    rerender({ active: false });
    await waitFor(() => expect(wakeLock.sentinels[0].released).toBe(true));
  });

  it("記録中でなければ何もしない", async () => {
    renderHook(() => useWakeLock(false));
    await Promise.resolve();
    expect(wakeLock.request).not.toHaveBeenCalled();
  });

  it("設定で切っていれば何もしない", async () => {
    saveLocalSettings({ keepScreenAwake: false });
    renderHook(() => useWakeLock(true));
    await Promise.resolve();
    expect(wakeLock.request).not.toHaveBeenCalled();
  });

  it("別のアプリに移ってブラウザが解放したら、戻ったときに取り直す", async () => {
    renderHook(() => useWakeLock(true));
    await waitFor(() => expect(wakeLock.request).toHaveBeenCalledTimes(1));

    // 画面を離れると、ブラウザが解放する
    await act(async () => {
      setVisibility("hidden");
      await wakeLock.sentinels[0].release();
    });
    expect(wakeLock.request).toHaveBeenCalledTimes(1);

    await act(async () => setVisibility("visible"));
    await waitFor(() => expect(wakeLock.request).toHaveBeenCalledTimes(2));
  });

  it("画面を離れたら（アンマウント）解放する", async () => {
    const { unmount } = renderHook(() => useWakeLock(true));
    await waitFor(() => expect(wakeLock.sentinels).toHaveLength(1));
    unmount();
    await waitFor(() => expect(wakeLock.sentinels[0].released).toBe(true));
  });

  it("Wake Lock に対応していないブラウザでは何もしない（エラーにならない）", () => {
    Reflect.deleteProperty(navigator, "wakeLock");
    expect(() => renderHook(() => useWakeLock(true))).not.toThrow();
  });

  it("ブラウザに断られても（電池残量が少ないなど）エラーにしない", async () => {
    wakeLock.request.mockRejectedValueOnce(new Error("NotAllowedError"));
    renderHook(() => useWakeLock(true));
    await waitFor(() => expect(wakeLock.request).toHaveBeenCalledTimes(1));
  });
});
