import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ExerciseProgressCharts } from "@/components/progress/exercise-progress-chart";
import { ExerciseSwitcher } from "@/components/progress/exercise-progress-controls";
import { RangeTabs } from "@/components/progress/range-tabs";
import { PersonalRecordItem } from "@/components/progress/personal-record-list";
import { ProgressSync } from "@/components/progress/progress-sync";
import { BODY_PART_LABELS } from "@/lib/exercise";
import { parseProgressRange } from "@/lib/progress-range";
import { isId } from "@/lib/id";
import { requireUser } from "@/server/auth/session";
import {
  getExerciseProgress,
  getPersonalRecords,
  listRecordedExercises,
} from "@/server/progress/progress-service";

export const metadata: Metadata = { title: "種目別グラフ" };

type Props = PageProps<"/progress/exercises/[id]">;

/**
 * 種目別グラフ（S-21、F-30）。進捗トップの自己ベスト一覧から開き、画面内で種目・期間を切り替える。
 * 本人から見えない種目・存在しない種目は 404。
 */
export default function ExerciseProgressPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <Link href="/progress" className="text-sm text-blue-600 underline">
        ← 進捗
      </Link>
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({ params, searchParams }: Props) {
  const user = await requireUser();
  const { id } = await params;
  if (!isId(id)) notFound();
  const range = parseProgressRange((await searchParams).range);

  const [progress, recorded, records] = await Promise.all([
    getExerciseProgress(user.id, id, range),
    listRecordedExercises(user.id),
    getPersonalRecords(user.id, id),
  ]);
  if (!progress) notFound();
  const { exercise, points } = progress;
  // まだ記録のない種目を開いたときも、選択欄に今の種目を出す
  const choices = recorded.some((e) => e.id === exercise.id)
    ? recorded
    : [exercise, ...recorded];

  return (
    <>
      <ProgressSync userId={user.id} />
      <div className="flex items-baseline gap-2">
        <h1 className="text-xl font-bold">{exercise.name}</h1>
        <span className="text-sm text-neutral-500">
          {BODY_PART_LABELS[exercise.bodyPart]}
        </span>
      </div>
      <div className="flex w-full flex-col gap-3">
        <ExerciseSwitcher
          exercises={choices}
          currentId={exercise.id}
          range={range}
        />
        <RangeTabs
          basePath={`/progress/exercises/${exercise.id}`}
          current={range}
        />
      </div>
      <section aria-labelledby="graph-heading" className="w-full">
        <h2 id="graph-heading" className="sr-only">
          推移
        </h2>
        <ExerciseProgressCharts kind={exercise.kind} points={points} />
      </section>
      {exercise.kind !== "CARDIO" && (
        <section aria-labelledby="records-heading" className="w-full">
          <h2 id="records-heading" className="mb-2 font-bold">
            自己ベスト
          </h2>
          {records[0] ? (
            <PersonalRecordItem record={records[0]} open />
          ) : (
            <p className="text-sm text-neutral-500">
              まだ自己ベストはありません。
            </p>
          )}
        </section>
      )}
    </>
  );
}
