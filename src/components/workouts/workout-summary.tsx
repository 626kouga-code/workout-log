"use client";

import { useSearchParams } from "next/navigation";
import { summarizeWorkout } from "@/client/workouts/summary";
import { useAutoSync } from "@/client/workouts/use-auto-sync";
import { useWorkout, type WorkoutView } from "@/client/workouts/use-workout";
import { OfflineSafeLink } from "@/components/offline-safe-link";
import { describeSet } from "./exercise-card";
import { PrBadge } from "./pr-badge";
import { toJstTime } from "@/lib/date";
import { RECORD_PAGE } from "@/lib/offline-pages";

/** ワークアウト完了画面（S-12）：総ボリューム・時間など、更新した自己ベスト */
export function WorkoutSummaryView({ userId }: { userId: string }) {
  useAutoSync(userId);
  const workoutId = useSearchParams().get("id");
  const view = useWorkout(workoutId);

  if (view === undefined) {
    return <p className="px-4 py-6 text-sm text-neutral-500">読み込み中…</p>;
  }
  if (view === null) {
    return (
      <main className="mx-auto flex max-w-2xl flex-col items-start gap-2 px-4 py-6 text-sm">
        この端末にはこのワークアウトの記録がありません。
        <OfflineSafeLink href="/workouts" className="text-blue-600 underline">
          記録トップへ
        </OfflineSafeLink>
      </main>
    );
  }

  const { workout } = view;
  const summary = summarizeWorkout(
    workout,
    view.exercises.length,
    view.exercises.flatMap((exercise) => exercise.sets),
  );
  const items = [
    {
      label: "総ボリューム",
      value: `${summary.volumeKg.toLocaleString("ja-JP")} kg`,
    },
    {
      label: "時間",
      value:
        summary.durationMinutes === null
          ? "記録中"
          : `${summary.durationMinutes} 分`,
    },
    { label: "種目", value: `${summary.exerciseCount} 種目` },
    { label: "完了したセット", value: `${summary.completedSetCount} セット` },
  ];

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6">
      <h1 className="text-xl font-bold">おつかれさまでした</h1>
      <p className="text-sm text-neutral-500">
        {workout.performedOn}　{toJstTime(new Date(workout.startedAt))}
        {workout.finishedAt && ` 〜 ${toJstTime(new Date(workout.finishedAt))}`}
      </p>
      <dl className="grid grid-cols-2 gap-3">
        {items.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-neutral-200 bg-white px-4 py-3"
          >
            <dt className="text-xs text-neutral-500">{item.label}</dt>
            <dd className="mt-1 text-lg font-bold tabular-nums">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
      <PersonalRecordList view={view} />
      {workout.finishedAt === null ? (
        <OfflineSafeLink
          href={RECORD_PAGE}
          className="flex min-h-11 items-center justify-center rounded-lg bg-blue-600 font-bold text-white"
        >
          記録に戻る
        </OfflineSafeLink>
      ) : (
        <OfflineSafeLink
          href="/workouts"
          className="flex min-h-11 items-center justify-center rounded-lg bg-blue-600 font-bold text-white"
        >
          記録トップへ
        </OfflineSafeLink>
      )}
    </main>
  );
}

/** このワークアウトで更新した自己ベスト（F-33）。なければ何も出さない */
function PersonalRecordList({ view }: { view: WorkoutView }) {
  const rows = view.exercises.flatMap(({ exercise, sets, personalRecords }) =>
    sets
      .filter((set) => personalRecords[set.id])
      .map((set) => ({
        id: set.id,
        name: exercise?.name ?? "",
        set: describeSet(exercise?.kind ?? "WEIGHT", set),
        types: personalRecords[set.id],
      })),
  );
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="personal-records-heading">
      <h2 id="personal-records-heading" className="font-bold">
        更新した自己ベスト
      </h2>
      <ul
        aria-labelledby="personal-records-heading"
        className="mt-2 flex flex-col gap-2"
      >
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3"
          >
            <span className="font-bold">{row.name}</span>
            <span className="tabular-nums">{row.set}</span>
            <PrBadge types={row.types} />
          </li>
        ))}
      </ul>
    </section>
  );
}
