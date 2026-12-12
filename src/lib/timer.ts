/**
 * 休憩タイマーの計算（F-22・F-23）。
 * 残り時間は「終わる時刻」から毎回計算する。1 秒ずつ減らす方式だと、画面をバックグラウンドにして
 * タイマーの処理が止まったり遅れたりしたときにずれるため。
 */

export type TimerState = {
  /** 終わる時刻（ミリ秒） */
  endsAt: number;
  /** 全体の秒数（±15 秒の調整を含む。進み具合の表示に使う） */
  totalSeconds: number;
  /** 何の休憩か（種目名など） */
  label: string;
  /** 終わったことを知らせ（振動・音）済みか */
  notified: boolean;
};

export const ADJUST_STEP_SECONDS = 15;
export const TIMER_PRESETS = [30, 60, 90, 120] as const;
export const TIMER_MAX_SECONDS = 3600;

export function createTimer(
  seconds: number,
  label: string,
  now: number,
): TimerState {
  return {
    endsAt: now + seconds * 1000,
    totalSeconds: seconds,
    label,
    notified: false,
  };
}

/**
 * 残りの秒数（切り上げ。終わっていれば 0）。全体の秒数は超えない：
 * 画面が覚えている「今」がタイマーを始めた時刻より古いまま 1 回描かれることがあり
 * （タイマーが動いていない間は今の時刻を更新しないため）、そのとき 1:31 のように多く出さないように。
 */
export function remainingSeconds(state: TimerState, now: number): number {
  return Math.min(
    state.totalSeconds,
    Math.max(0, Math.ceil((state.endsAt - now) / 1000)),
  );
}

export function isFinished(state: TimerState, now: number): boolean {
  return state.endsAt <= now;
}

/**
 * 残り時間を増やす・減らす。減らしても今より前にはしない（0 秒で終わる）。
 * 終わったあとに +15 秒すると、今から 15 秒のタイマーになる。
 */
export function adjustTimer(
  state: TimerState,
  deltaSeconds: number,
  now: number,
): TimerState {
  const base = Math.max(state.endsAt, now);
  const endsAt = Math.max(now, base + deltaSeconds * 1000);
  const remaining = Math.ceil((endsAt - now) / 1000);
  return {
    ...state,
    endsAt,
    totalSeconds: Math.max(state.totalSeconds + deltaSeconds, remaining),
    notified: endsAt > now ? false : state.notified,
  };
}

/** "1:30" のように分と秒で表す */
export function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
