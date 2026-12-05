import "server-only";
import { jstToday } from "@/lib/date";
import { BODY_PARTS, type BodyPart, type ExerciseKind } from "@/lib/exercise";
import {
  addSetToDatedBests,
  emptyDatedBests,
  type DatedPersonalBests,
  type RecordSet,
} from "@/lib/personal-records";
import {
  recentWeekStarts,
  summarizeWeeks,
  SUMMARY_WEEKS,
  type SummaryWorkout,
  type WeeklySummary,
} from "@/lib/weekly-summary";
import { db } from "@/server/db";

/**
 * 進捗トップ（S-20）の集計（docs/06「集計処理」）。
 * 集計結果のテーブルは持たず、その都度セットから集計する（docs/05）。
 */

/** 自己ベスト一覧（F-32）の 1 種目 */
export type ExercisePersonalRecords = {
  exerciseId: string;
  name: string;
  bodyPart: BodyPart;
  kind: ExerciseKind;
  bests: DatedPersonalBests;
};

/** 自己ベストの集計に使う、完了したセット 1 件 */
type SetRow = RecordSet & {
  exerciseId: string;
  /** 実施日（日本時間の日付 "YYYY-MM-DD"） */
  performedOn: string;
};

const toDate = (value: Date) => value.toISOString().slice(0, 10);
const toDateOnly = (date: string) => new Date(`${date}T00:00:00.000Z`);

/**
 * 種目ごとの自己ベストと達成日。終了済みのワークアウトの完了したセットだけから作る
 * （PR の判定 getCurrentBests と同じ条件）。有酸素は対象外。並びは部位順 → 名前順。
 */
export async function getPersonalRecords(
  userId: string,
): Promise<ExercisePersonalRecords[]> {
  // 3 年分（2 万セット）でも 1 秒以内に返すため（非機能要件）、入れ子の findMany ではなく
  // JOIN 1 回でセットの値だけを取る（種目名などは種目ごとに 1 回だけ別に取る）。
  // 達成日を「最初に達成した日」にするため、古いワークアウトから順に並べる
  const rows = await db.$queryRaw<SetRow[]>`
    SELECT
      we.exercise_id AS exerciseId,
      CAST(s.weight_kg AS DOUBLE) AS weightKg,
      s.reps AS reps,
      s.duration_seconds AS durationSeconds,
      DATE_FORMAT(w.performed_on, '%Y-%m-%d') AS performedOn
    FROM workout_sets s
    JOIN workout_exercises we ON we.id = s.workout_exercise_id
    JOIN workouts w ON w.id = we.workout_id
    WHERE w.user_id = ${userId}
      AND w.finished_at IS NOT NULL
      AND s.completed_at IS NOT NULL
    ORDER BY w.started_at, w.id`;

  const exercises = await db.exercise.findMany({
    where: {
      id: { in: [...new Set(rows.map((row) => row.exerciseId))] },
      kind: { not: "CARDIO" },
    },
    select: { id: true, name: true, bodyPart: true, kind: true },
  });
  const byExercise = new Map<string, ExercisePersonalRecords>(
    exercises.map((exercise) => [
      exercise.id,
      {
        exerciseId: exercise.id,
        name: exercise.name,
        bodyPart: exercise.bodyPart as BodyPart,
        kind: exercise.kind as ExerciseKind,
        bests: emptyDatedBests(),
      },
    ]),
  );

  for (const row of rows) {
    const current = byExercise.get(row.exerciseId);
    if (!current) continue; // 有酸素
    addSetToDatedBests(current.bests, current.kind, row, row.performedOn);
  }

  return [...byExercise.values()]
    .filter((item) => hasAnyRecord(item.bests))
    .sort(
      (a, b) =>
        BODY_PARTS.indexOf(a.bodyPart) - BODY_PARTS.indexOf(b.bodyPart) ||
        a.name.localeCompare(b.name, "ja"),
    );
}

/** 重量・回数が 0 だけのセットしかない種目は、一覧に出さない */
function hasAnyRecord(bests: DatedPersonalBests): boolean {
  return (
    bests.maxWeight !== null ||
    bests.estimated1rm !== null ||
    Object.keys(bests.repsByWeight).length > 0 ||
    Object.keys(bests.durationByWeight).length > 0
  );
}

/** 直近 n 週（日本時間の月曜始まり、今週を含む）の週間サマリー（F-34）。終了済みのワークアウトだけ数える */
export async function getWeeklySummary(
  userId: string,
  weeks: number = SUMMARY_WEEKS,
  now: Date = new Date(),
): Promise<WeeklySummary> {
  const today = jstToday(now);
  const weekStarts = recentWeekStarts(today, weeks);
  const workouts = await db.workout.findMany({
    where: {
      userId,
      finishedAt: { not: null },
      performedOn: { gte: toDateOnly(weekStarts[0]) },
    },
    select: {
      performedOn: true,
      exercises: {
        select: {
          exercise: { select: { bodyPart: true } },
          sets: {
            select: { weightKg: true, reps: true, completedAt: true },
          },
        },
      },
    },
  });

  const summaryWorkouts: SummaryWorkout[] = workouts.map((workout) => ({
    performedOn: toDate(workout.performedOn),
    sets: workout.exercises.flatMap(({ exercise, sets }) =>
      sets.map((set) => ({
        bodyPart: exercise.bodyPart as BodyPart,
        weightKg: set.weightKg === null ? null : Number(set.weightKg),
        reps: set.reps,
        completedAt: set.completedAt,
      })),
    ),
  }));
  return summarizeWeeks(summaryWorkouts, weekStarts);
}
