"use client";

import { useState } from "react";
import { unlockAlertSound } from "@/client/timer/alert";
import { startTimer } from "@/client/timer/timer-store";
import { formatTimer, TIMER_MAX_SECONDS, TIMER_PRESETS } from "@/lib/timer";
import { RestTimer, useTimerState } from "./rest-timer";

/**
 * 単体のタイマー（S-17、F-23）。記録とは関係なく、秒数を選んで使う。
 * 記録画面の休憩タイマーと同じタイマーなので、動いているものがあればそれを出す。
 */
export function TimerPanel() {
  const state = useTimerState();
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);

  const start = (seconds: number) => {
    unlockAlertSound();
    setError(null);
    startTimer(seconds, "");
  };

  return (
    <div className="flex flex-col gap-4">
      {state ? (
        <RestTimer large />
      ) : (
        <p className="text-sm text-neutral-500">秒数を選ぶと始まります。</p>
      )}

      <section aria-labelledby="preset-heading" className="flex flex-col gap-2">
        <h2 id="preset-heading" className="text-sm font-bold">
          よく使う秒数
        </h2>
        <div className="grid grid-cols-4 gap-2">
          {TIMER_PRESETS.map((seconds) => (
            <button
              key={seconds}
              type="button"
              aria-label={`${seconds}秒で開始`}
              onClick={() => start(seconds)}
              className="flex min-h-14 flex-col items-center justify-center rounded-lg border border-blue-300 bg-white font-bold text-blue-700 hover:bg-blue-50"
            >
              {formatTimer(seconds)}
            </button>
          ))}
        </div>
      </section>

      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const seconds = Number(custom.trim());
          if (
            !Number.isInteger(seconds) ||
            seconds < 1 ||
            seconds > TIMER_MAX_SECONDS
          ) {
            setError(`1〜${TIMER_MAX_SECONDS} 秒の整数で入力してください`);
            return;
          }
          start(seconds);
        }}
      >
        <label className="flex flex-1 flex-col gap-1 text-sm">
          秒数を指定
          <input
            type="text"
            inputMode="numeric"
            value={custom}
            placeholder="例：45"
            onChange={(e) => setCustom(e.target.value)}
            aria-invalid={error ? true : undefined}
            className="min-h-11 rounded-lg border border-neutral-300 px-3"
          />
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-blue-600 px-4 font-bold text-white"
        >
          開始
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
