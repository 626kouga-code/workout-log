import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearTimer, getTimer, startTimer } from "@/client/timer/timer-store";

const playAlert = vi.fn();
vi.mock("@/client/timer/alert", () => ({
  playAlert,
  unlockAlertSound: vi.fn(),
}));

const { RestTimer } = await import("./rest-timer");
const { TimerPanel } = await import("./timer-panel");

const T0 = new Date("2026-11-29T10:00:00.000Z");

/** 時計を進め、その間のタイマーの処理を走らせる */
const advance = (seconds: number) =>
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });

const timerText = () => screen.getByRole("timer", { name: "休憩タイマー" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  playAlert.mockReset();
  clearTimer();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("休憩タイマー", () => {
  it("タイマーがなければ何も出さない", () => {
    const { container } = render(<RestTimer />);
    expect(container).toBeEmptyDOMElement();
  });

  it("残り時間を、開始からの時間で減らしていく", () => {
    startTimer(90, "ベンチプレス");
    render(<RestTimer />);
    expect(timerText()).toHaveTextContent("1:30");
    expect(timerText()).toHaveTextContent("休憩（ベンチプレス）");
    advance(30);
    expect(timerText()).toHaveTextContent("1:00");
  });

  it("±15 秒で残り時間を変えられる", () => {
    startTimer(90, "");
    render(<RestTimer />);
    fireEvent.click(screen.getByRole("button", { name: "15秒増やす" }));
    expect(timerText()).toHaveTextContent("1:45");
    fireEvent.click(screen.getByRole("button", { name: "15秒減らす" }));
    fireEvent.click(screen.getByRole("button", { name: "15秒減らす" }));
    expect(timerText()).toHaveTextContent("1:15");
  });

  it("スキップするとタイマーが消える", () => {
    startTimer(90, "");
    render(<RestTimer />);
    fireEvent.click(screen.getByRole("button", { name: "スキップ" }));
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(getTimer()).toBeNull();
  });

  it("終わったら 1 回だけ知らせ、「休憩終了」を出す。閉じると消える", () => {
    startTimer(60, "スクワット");
    render(<RestTimer />);
    advance(59);
    expect(playAlert).not.toHaveBeenCalled();
    advance(1);
    expect(playAlert).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "休憩終了（スクワット）",
    );
    advance(10);
    expect(playAlert).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("画面を離れている間に終わっていたら、戻ったときに「休憩終了」を出して知らせる", () => {
    startTimer(60, "");
    const first = render(<RestTimer />);
    advance(10);
    first.unmount();

    // 画面を離れている間（タイマーの処理は動かない）に時間が過ぎる
    vi.setSystemTime(new Date(T0.getTime() + 5 * 60 * 1000));
    expect(playAlert).not.toHaveBeenCalled();

    render(<RestTimer />);
    expect(screen.getByRole("status")).toHaveTextContent("休憩終了");
    expect(playAlert).toHaveBeenCalledTimes(1);
  });

  it("バックグラウンドから戻ったとき（処理が止まっていても）、時刻を取り直して残り時間を出す", () => {
    startTimer(90, "");
    render(<RestTimer />);
    // 処理が走らないまま 40 秒たったことにする
    vi.setSystemTime(new Date(T0.getTime() + 40 * 1000));
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(timerText()).toHaveTextContent("0:50");
  });
});

describe("タイマー画面（S-17）", () => {
  it.each([30, 60, 90, 120])("%i 秒のプリセットで始められる", (seconds) => {
    render(<TimerPanel />);
    fireEvent.click(screen.getByRole("button", { name: `${seconds}秒で開始` }));
    expect(getTimer()?.totalSeconds).toBe(seconds);
    expect(screen.getByRole("timer")).toBeInTheDocument();
  });

  it("秒数を指定して始められ、範囲外は理由を出す", () => {
    render(<TimerPanel />);
    const input = screen.getByRole("textbox", { name: "秒数を指定" });
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "開始" }));
    expect(screen.getByRole("alert")).toHaveTextContent("1〜3600 秒");
    expect(getTimer()).toBeNull();

    fireEvent.change(input, { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "開始" }));
    expect(timerHasSeconds(45)).toBe(true);
  });
});

const timerHasSeconds = (seconds: number) =>
  getTimer()?.totalSeconds === seconds;
