"use client";

import { useEffect } from "react";
import { getLocalSettings } from "./settings-store";

/**
 * 記録中（active の間）、画面がスリープしないようにする（Screen Wake Lock API。docs/03「PWA」）。
 * - 設定で「画面を消さない」を切っていたら何もしない。設定は圏外でも読める端末の写しを見る
 * - 対応していないブラウザ・HTTPS でないときは何もしない
 * - 別のアプリやタブに移るとブラウザが自動で解放するので、画面に戻ったら取り直す
 * - active が false になったとき・画面を離れたときに解放する
 *
 * 設定は描画中ではなく effect の中で読む。画面を離れて設定を変え、戻ってきたとき
 * （cacheComponents では前の画面が隠れたまま残り、戻ると effect だけがやり直される）にも新しい値を使うため。
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === "undefined") return;
    if (!getLocalSettings().keepScreenAwake) return;
    const wakeLock = navigator.wakeLock;
    if (!wakeLock) return;

    let sentinel: WakeLockSentinel | null = null;
    let disposed = false;

    const request = async () => {
      if (document.visibilityState !== "visible" || sentinel) return;
      try {
        const next = await wakeLock.request("screen");
        if (disposed) {
          await next.release();
          return;
        }
        sentinel = next;
        // ブラウザが解放したら（タブを離れたなど）、次に戻ったときに取り直せるよう忘れる
        next.addEventListener("release", () => {
          if (sentinel === next) sentinel = null;
        });
      } catch {
        // 電池残量が少ないなどで断られることがある。記録はそのまま続けられるので何もしない
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void request();
    };

    void request();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [active]);
}
