"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { playAlert } from "@/client/timer/alert";
import {
  adjustTimer,
  clearTimer,
  getTimer,
  markTimerNotified,
  subscribeTimer,
} from "@/client/timer/timer-store";
import {
  ADJUST_STEP_SECONDS,
  formatTimer,
  isFinished,
  remainingSeconds,
} from "@/lib/timer";

/** 今のタイマーの状態（サーバーで描くときは、タイマーなし） */
export function useTimerState() {
  return useSyncExternalStore(subscribeTimer, getTimer, () => null);
}

/**
 * 今の時刻。タイマーが動いている間は細かく更新し、画面に戻ってきたときもすぐ取り直す
 * （バックグラウンドではブラウザがタイマーの処理を止めることがあるため）。
 */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    document.addEventListener("visibilitychange", update);
    const interval = running ? setInterval(update, 250) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", update);
      if (interval) clearInterval(interval);
    };
  }, [running]);
  return now;
}

const buttonClass =
  "flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm font-bold";

/**
 * 休憩タイマー（F-22・F-23）。残り時間・±15 秒・スキップを出し、終わったら振動と音で知らせる。
 * 画面を離れているうちに終わっていたら、戻ってきたときに「休憩終了」を出して知らせる。
 * タイマーがないときは何も出さない。
 */
export function RestTimer({ large = false }: { large?: boolean }) {
  const state = useTimerState();
  const now = useNow(state !== null);
  const finished = state !== null && isFinished(state, now);

  useEffect(() => {
    if (state && finished && !state.notified) {
      markTimerNotified();
      playAlert();
    }
  }, [state, finished]);

  if (!state) return null;

  if (finished) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-lg bg-green-100 px-3 py-2 text-green-900"
      >
        <span className="flex-1 font-bold">
          休憩終了{state.label && `（${state.label}）`}
        </span>
        <button
          type="button"
          onClick={() => adjustTimer(ADJUST_STEP_SECONDS)}
          className={`${buttonClass} hover:bg-green-200`}
        >
          +{ADJUST_STEP_SECONDS}秒
        </button>
        <button
          type="button"
          onClick={clearTimer}
          className={`${buttonClass} hover:bg-green-200`}
        >
          閉じる
        </button>
      </div>
    );
  }

  const remaining = remainingSeconds(state, now);
  const progress =
    state.totalSeconds > 0 ? 1 - remaining / state.totalSeconds : 1;
  return (
    <div
      role="timer"
      aria-label="休憩タイマー"
      className="flex flex-col gap-1 rounded-lg bg-blue-50 px-3 py-2"
    >
      <div className="flex items-center gap-2">
        <div className="flex flex-1 flex-col">
          <span className="text-xs text-neutral-600">
            休憩{state.label && `（${state.label}）`}
          </span>
          <span
            className={`font-bold tabular-nums ${large ? "text-5xl" : "text-2xl"}`}
          >
            {formatTimer(remaining)}
          </span>
        </div>
        <button
          type="button"
          aria-label={`${ADJUST_STEP_SECONDS}秒減らす`}
          onClick={() => adjustTimer(-ADJUST_STEP_SECONDS)}
          className={`${buttonClass} bg-white hover:bg-neutral-100`}
        >
          −{ADJUST_STEP_SECONDS}
        </button>
        <button
          type="button"
          aria-label={`${ADJUST_STEP_SECONDS}秒増やす`}
          onClick={() => adjustTimer(ADJUST_STEP_SECONDS)}
          className={`${buttonClass} bg-white hover:bg-neutral-100`}
        >
          +{ADJUST_STEP_SECONDS}
        </button>
        <button
          type="button"
          onClick={clearTimer}
          className={`${buttonClass} text-blue-700 hover:bg-blue-100`}
        >
          スキップ
        </button>
      </div>
      <div
        aria-hidden="true"
        className="h-1 overflow-hidden rounded-full bg-blue-100"
      >
        <div
          className="h-full bg-blue-600"
          style={{ width: `${Math.min(100, progress * 100)}%` }}
        />
      </div>
    </div>
  );
}
