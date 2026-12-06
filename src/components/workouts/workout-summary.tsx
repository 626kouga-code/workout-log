"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { flushOutbox } from "@/client/workouts/outbox";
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
        <>
          <PostButton workoutId={workout.id} />
          <OfflineSafeLink
            href="/workouts"
            className="flex min-h-11 items-center justify-center rounded-lg border border-blue-600 font-bold text-blue-600"
          >
            記録トップへ
          </OfflineSafeLink>
        </>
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

/**
 * 「投稿する」（F-52）：このワークアウトを添付した状態で投稿画面を開く。
 * 投稿画面はサーバーの記録から添付の候補を出すので、送信待ちを送り終えてから移る。
 */
function PostButton({ workoutId }: { workoutId: string }) {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    setError(null);
    if (!navigator.onLine) {
      setError("圏外では投稿できません。通信できるところで開いてください");
      return;
    }
    setOpening(true);
    const result = await flushOutbox();
    if (result === "failed") {
      setOpening(false);
      setError("記録を送れませんでした。時間をおいてやり直してください");
      return;
    }
    router.push(`/posts/new?workoutId=${encodeURIComponent(workoutId)}`);
    // 離れた画面は隠して残る（Activity）ので、戻ったときに押せるよう戻しておく
    setOpening(false);
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={open}
        disabled={opening}
        className="min-h-11 rounded-lg bg-blue-600 font-bold text-white disabled:opacity-50"
      >
        {opening ? "記録を送っています…" : "このワークアウトを投稿する"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
