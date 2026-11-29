import {
  adjustTimer as adjust,
  createTimer,
  TIMER_MAX_SECONDS,
  type TimerState,
} from "@/lib/timer";

/**
 * 休憩タイマーの状態（F-22・F-23）。タイマーは 1 つだけで、記録画面とタイマー画面（S-17）で共有する。
 * ブラウザ（localStorage）に保存するので、画面を離れたり再読み込みしたりしても続きから表示できる。
 * React からは useSyncExternalStore で読む。
 */

const KEY = "workout-log:timer";

const listeners = new Set<() => void>();
let cache: { raw: string | null; state: TimerState | null } = {
  raw: null,
  state: null,
};

function read(): TimerState | null {
  if (typeof localStorage === "undefined") return null;
  const raw = localStorage.getItem(KEY);
  if (raw === cache.raw) return cache.state;
  let state: TimerState | null = null;
  try {
    state = raw ? (JSON.parse(raw) as TimerState) : null;
  } catch {
    state = null;
  }
  cache = { raw, state };
  return state;
}

function write(state: TimerState | null): void {
  if (state) localStorage.setItem(KEY, JSON.stringify(state));
  else localStorage.removeItem(KEY);
  listeners.forEach((listener) => listener());
}

export function getTimer(): TimerState | null {
  return read();
}

export function subscribeTimer(listener: () => void): () => void {
  listeners.add(listener);
  // 別のタブで変えたときも追いかける
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** タイマーを始める（動いていれば、新しい秒数でやり直す） */
export function startTimer(
  seconds: number,
  label: string,
  now: number = Date.now(),
): void {
  const clamped = Math.min(Math.max(Math.round(seconds), 1), TIMER_MAX_SECONDS);
  write(createTimer(clamped, label, now));
}

export function adjustTimer(deltaSeconds: number, now: number = Date.now()) {
  const state = read();
  if (state) write(adjust(state, deltaSeconds, now));
}

/** 終わったことを知らせ済みにする（同じタイマーで 2 回鳴らさない） */
export function markTimerNotified(): void {
  const state = read();
  if (state && !state.notified) write({ ...state, notified: true });
}

/** スキップ・閉じる・ログアウト */
export function clearTimer(): void {
  if (typeof localStorage !== "undefined") write(null);
}
