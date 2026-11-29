"use client";

import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { warmOfflinePages } from "@/client/offline-cache";
import { findInProgressWorkout, startWorkout } from "@/client/workouts/actions";
import { localDb } from "@/client/workouts/local-db";
import { flushOutbox } from "@/client/workouts/outbox";
import { useAutoSync } from "@/client/workouts/use-auto-sync";
import { goTo, OfflineSafeLink } from "@/components/offline-safe-link";
import { StartRoutineButton } from "@/components/routines/start-routine-button";
import { RECORD_PAGE } from "@/lib/offline-pages";
import type { OfflineRoutine } from "@/server/routines/routine-service";

const buttonClass =
  "flex min-h-11 w-full items-center justify-center rounded-lg bg-blue-600 px-4 font-bold text-white disabled:opacity-50";

/**
 * 記録トップ（S-10）の「空のワークアウトを開始」と「メニューから開始」。
 * 記録中のワークアウトが端末にあれば、代わりに「記録を再開」だけを出す。
 */
export function StartWorkout({ userId }: { userId: string }) {
  useAutoSync(userId);
  const router = useRouter();
  // 記録画面を先に保存しておき、圏外になってから開いても表示できるようにする
  useEffect(() => {
    void warmOfflinePages();
  }, []);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 読み込み中は undefined、記録中のものがなければ null
  const inProgress = useLiveQuery(
    async () => (await findInProgressWorkout()) ?? null,
    [],
  );

  if (inProgress) {
    return (
      <OfflineSafeLink href={RECORD_PAGE} className={buttonClass}>
        記録を再開
      </OfflineSafeLink>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <button
        type="button"
        disabled={inProgress === undefined || starting}
        onClick={async () => {
          setStarting(true);
          setError(null);
          try {
            await startWorkout();
            void flushOutbox();
            goTo(router.push, RECORD_PAGE);
          } catch {
            setError("開始できませんでした");
            setStarting(false);
          }
        }}
        className={buttonClass}
      >
        空のワークアウトを開始
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <StartFromRoutine />
    </div>
  );
}

/** 「メニューから開始」：端末に保存したメニューを並べる（圏外でも使える） */
function StartFromRoutine() {
  const routines = useLiveQuery(() => localDb.routines.toArray(), []);
  if (routines === undefined) return null;
  return (
    <section aria-labelledby="start-routine-heading" className="mt-2">
      <h2 id="start-routine-heading" className="mb-1 text-sm font-bold">
        メニューから開始
      </h2>
      {routines.length === 0 ? (
        <p className="text-sm text-neutral-500">
          メニューはまだありません。
          <Link href="/routines/new" className="text-blue-600 underline">
            メニューを作る
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {sortByName(routines).map((routine) => (
            <li key={routine.id}>
              <StartRoutineButton
                routine={routine}
                className={routineButtonClass}
              >
                <span className="font-bold">{routine.name}</span>
                <span className="text-sm text-neutral-500">
                  {routine.items.length} 種目
                </span>
              </StartRoutineButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const routineButtonClass =
  "flex min-h-11 w-full items-center justify-between rounded-lg border border-blue-300 bg-white px-4 text-left hover:bg-blue-50 disabled:opacity-50";

const sortByName = (routines: OfflineRoutine[]) =>
  [...routines].sort((a, b) => a.name.localeCompare(b.name, "ja"));
