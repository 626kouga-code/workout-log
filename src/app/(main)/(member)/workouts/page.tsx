import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HistoryList } from "@/components/workouts/history-list";
import { StartWorkout } from "@/components/workouts/start-workout";
import { WorkoutCalendar } from "@/components/workouts/workout-calendar";
import { monthOf } from "@/lib/calendar";
import { jstToday } from "@/lib/date";
import { PAGE_SIZE } from "@/lib/pagination";
import { parseMonth } from "@/lib/validation/workout-history";
import { requireUser } from "@/server/auth/session";
import { getUntrainedBodyParts } from "@/server/progress/progress-service";
import { listExercises } from "@/server/exercises/exercise-service";
import {
  listWorkoutDays,
  listWorkoutHistory,
} from "@/server/workouts/history-service";

export const metadata: Metadata = { title: "記録" };

/** 記録トップ（S-10）：ワークアウトの開始・カレンダー・履歴リスト（F-15） */
export default function WorkoutsPage({ searchParams }: PageProps<"/workouts">) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <h1 className="text-xl font-bold">記録</h1>
      <Suspense>
        <StartWorkoutLoader />
      </Suspense>
      <Suspense
        fallback={
          <div className="h-80 w-full rounded-xl border border-neutral-200 bg-white" />
        }
      >
        <CalendarLoader searchParams={searchParams} />
      </Suspense>
      <section aria-labelledby="history-heading" className="w-full">
        <h2 id="history-heading" className="mb-2 font-bold">
          履歴
        </h2>
        <Suspense
          fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
        >
          <HistoryLoader />
        </Suspense>
      </section>
      <div className="flex gap-4">
        <Link href="/routines" className="text-sm text-blue-600 underline">
          メニュー
        </Link>
        <Link href="/timer" className="text-sm text-blue-600 underline">
          タイマー
        </Link>
        <Link href="/exercises" className="text-sm text-blue-600 underline">
          種目の管理
        </Link>
      </div>
    </main>
  );
}

async function StartWorkoutLoader() {
  const user = await requireUser();
  // 最近やっていない部位を含むメニューを勧める（F-37）
  const untrained = await getUntrainedBodyParts(user.id);
  return <StartWorkout userId={user.id} untrained={untrained} />;
}

async function CalendarLoader({
  searchParams,
}: {
  searchParams: PageProps<"/workouts">["searchParams"];
}) {
  const user = await requireUser();
  const today = jstToday();
  const month = parseMonth((await searchParams).month) ?? monthOf(today);
  const workoutDays = await listWorkoutDays(user.id, month);
  return (
    <WorkoutCalendar month={month} workoutDays={workoutDays} today={today} />
  );
}

async function HistoryLoader() {
  const user = await requireUser();
  const [initialPage, exercises] = await Promise.all([
    listWorkoutHistory(user.id, { cursor: null, limit: PAGE_SIZE }),
    listExercises(user.id, { includeHidden: true }),
  ]);
  return <HistoryList initialPage={initialPage} exercises={exercises} />;
}
