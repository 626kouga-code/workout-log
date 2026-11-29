"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import {
  findInProgressWorkout,
  IN_PROGRESS_MESSAGE,
} from "@/client/workouts/actions";
import { useAutoSync } from "@/client/workouts/use-auto-sync";
import type { OfflineRoutine } from "@/server/routines/routine-service";
import { StartRoutineButton } from "./start-routine-button";

/**
 * メニュー一覧（S-15）の中身。各メニューを開いて編集でき、「開始」でそのメニューから記録を始める（F-21）。
 * 一覧はサーバーから受け取るので、作ったばかりで端末にまだないメニューでも始められる。
 */
export function RoutineList({
  userId,
  routines,
}: {
  userId: string;
  routines: OfflineRoutine[];
}) {
  // 端末のデータが本人のものか確かめ、送信待ちを送る（記録中かどうかを正しく見るため）
  useAutoSync(userId);
  // 読み込み中は undefined、記録中のものがなければ null
  const inProgress = useLiveQuery(
    async () => (await findInProgressWorkout()) ?? null,
    [],
  );

  if (routines.length === 0) {
    return (
      <p className="text-sm text-neutral-500">メニューはまだありません。</p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {inProgress && (
        <p className="text-sm text-neutral-500">{IN_PROGRESS_MESSAGE}</p>
      )}
      <ul aria-label="メニューの一覧" className="flex flex-col gap-2">
        {routines.map((routine) => (
          <li
            key={routine.id}
            className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white p-2"
          >
            <Link
              href={`/routines/${routine.id}`}
              className="flex min-h-11 flex-1 items-center justify-between rounded-lg px-2 hover:bg-neutral-50"
            >
              <span className="font-bold">{routine.name}</span>
              <span className="text-sm text-neutral-500">
                {routine.items.length} 種目
              </span>
            </Link>
            <StartRoutineButton
              routine={routine}
              disabled={inProgress !== null}
              className="flex min-h-11 items-center rounded-lg bg-blue-600 px-4 font-bold text-white disabled:opacity-50"
            >
              開始
            </StartRoutineButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
