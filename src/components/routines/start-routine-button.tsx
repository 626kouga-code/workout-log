"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  IN_PROGRESS_MESSAGE,
  startWorkoutFromRoutine,
} from "@/client/workouts/actions";
import { flushOutbox } from "@/client/workouts/outbox";
import { goTo } from "@/components/offline-safe-link";
import { RECORD_PAGE } from "@/lib/offline-pages";
import type { OfflineRoutine } from "@/server/routines/routine-service";

/**
 * 「メニューから開始」のボタン（F-21）。記録トップ（S-10）とメニュー一覧（S-15）で使う。
 * 端末の中でワークアウトを作ってから記録画面へ移るので、圏外でも始められる。
 */
export function StartRoutineButton({
  routine,
  disabled = false,
  className,
  children,
}: {
  routine: OfflineRoutine;
  disabled?: boolean;
  className: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-label={`${routine.name}を開始`}
        disabled={disabled || starting}
        onClick={async () => {
          setStarting(true);
          setError(null);
          try {
            await startWorkoutFromRoutine(routine);
            void flushOutbox();
            goTo(router.push, RECORD_PAGE);
            // 離れた画面は隠して残る（Activity）ので、戻ったときに押せるよう戻しておく
            setStarting(false);
          } catch (e) {
            setError(
              e instanceof Error && e.message === IN_PROGRESS_MESSAGE
                ? IN_PROGRESS_MESSAGE
                : "開始できませんでした",
            );
            setStarting(false);
          }
        }}
        className={className}
      >
        {children}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
