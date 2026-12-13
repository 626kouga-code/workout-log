import type { Settings } from "@/lib/validation/settings";

/**
 * 端末に置く設定の写し（localStorage）。記録画面は圏外でも開くので、サーバーに聞かずに読めるようにする。
 * - 端末用データの取り直し（refreshOfflineData）と、設定画面で変えたときに書く
 * - ログアウト・退会（clearLocalData）で消す
 * まだ一度も保存していなければ、DB の既定値と同じ値（画面を消さない）を返す。
 */

const KEY = "workout-log:settings";

export const DEFAULT_SETTINGS: Settings = { keepScreenAwake: true };

export function getLocalSettings(): Settings {
  if (typeof localStorage === "undefined") return DEFAULT_SETTINGS;
  const raw = localStorage.getItem(KEY);
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      keepScreenAwake:
        typeof parsed.keepScreenAwake === "boolean"
          ? parsed.keepScreenAwake
          : DEFAULT_SETTINGS.keepScreenAwake,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveLocalSettings(settings: Settings): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export function clearLocalSettings(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(KEY);
}
