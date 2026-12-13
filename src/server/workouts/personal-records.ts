import "server-only";
import type { ExerciseKind } from "@/lib/exercise";
import {
  addSetToBests,
  emptyBests,
  judgeSet,
  type PersonalBests,
  type PersonalRecordType,
  type RecordSet,
} from "@/lib/personal-records";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

/** 自己ベストを更新したセット（同期の応答で返す。F-33） */
export type UpdatedPersonalRecord = {
  setId: string;
  workoutExerciseId: string;
  exerciseId: string;
  types: PersonalRecordType[];
};

/** 種目ごとの自己ベストの現在値（端末に保存し、圏外でも PR を判定する） */
export type ExerciseBests = {
  exerciseId: string;
  kind: ExerciseKind;
  bests: PersonalBests;
};

type HistorySet = RecordSet & {
  id: string;
  workoutId: string;
  startedAt: Date;
};

/**
 * 指定したセットのうち、自己ベストを更新したものを返す（未完了のセット・更新なしは返さない）。
 * 比べる相手は、そのセットのワークアウトより前に開始したワークアウトの完了済みセットだけ
 * （同じワークアウトの前のセットとは比べない）。
 */
export async function judgePersonalRecords(
  userId: string,
  setIds: string[],
): Promise<UpdatedPersonalRecord[]> {
  if (setIds.length === 0) return [];
  const targets = await db.workoutSet.findMany({
    where: {
      id: { in: setIds },
      completedAt: { not: null },
      workoutExercise: { workout: { userId } },
    },
    select: {
      id: true,
      weightKg: true,
      reps: true,
      durationSeconds: true,
      workoutExercise: {
        select: {
          id: true,
          exerciseId: true,
          exercise: { select: { kind: true } },
          workout: { select: { id: true, startedAt: true } },
        },
      },
    },
  });
  if (targets.length === 0) return [];

  const exerciseIds = [
    ...new Set(targets.map((t) => t.workoutExercise.exerciseId)),
  ];
  const history = await loadCompletedSets(userId, exerciseIds);

  const updated: UpdatedPersonalRecord[] = [];
  for (const target of targets) {
    const { exerciseId, exercise, workout } = target.workoutExercise;
    const kind = exercise.kind as ExerciseKind;
    const earlier = (history.get(exerciseId) ?? []).filter(
      (set) =>
        set.workoutId !== workout.id && set.startedAt < workout.startedAt,
    );
    if (earlier.length === 0) continue;
    const bests = earlier.reduce(
      (acc, set) => addSetToBests(acc, kind, set),
      emptyBests(),
    );
    const types = judgeSet(bests, kind, toRecordSet(target));
    if (types.length > 0) {
      updated.push({
        setId: target.id,
        workoutExerciseId: target.workoutExercise.id,
        exerciseId,
        types,
      });
    }
  }
  return updated;
}

/**
 * 種目ごとの自己ベストの現在値。終了済みのワークアウトだけから作る
 * （記録中のワークアウトは含めないので、端末はこれと比べれば「前のワークアウトとだけ比べる」になる）。
 */
export async function getCurrentBests(
  userId: string,
): Promise<ExerciseBests[]> {
  // 記録画面を開くたびに呼ぶので、3 年分（2 万セット）でも 1 秒以内に返すよう（非機能要件）、
  // 入れ子の findMany ではなく JOIN 1 回でセットの値だけを取る（progress-service の getPersonalRecords と同じ）
  const rows = await db.$queryRaw<
    (SetValues & { exerciseId: string; kind: string })[]
  >`
    SELECT
      we.exercise_id AS exerciseId,
      e.kind AS kind,
      CAST(s.weight_kg AS DOUBLE) AS weightKg,
      s.reps AS reps,
      s.duration_seconds AS durationSeconds
    FROM workout_sets s
    JOIN workout_exercises we ON we.id = s.workout_exercise_id
    JOIN workouts w ON w.id = we.workout_id
    JOIN exercises e ON e.id = we.exercise_id
    WHERE w.user_id = ${userId}
      AND w.finished_at IS NOT NULL
      AND s.completed_at IS NOT NULL
      AND e.kind <> 'CARDIO'`;
  const byExercise = new Map<string, ExerciseBests>();
  for (const row of rows) {
    const kind = row.kind as ExerciseKind;
    const current = byExercise.get(row.exerciseId) ?? {
      exerciseId: row.exerciseId,
      kind,
      bests: emptyBests(),
    };
    current.bests = addSetToBests(current.bests, kind, toRecordSet(row));
    byExercise.set(row.exerciseId, current);
  }
  return [...byExercise.values()];
}

/**
 * 指定した種目の、本人の完了済みセット（ワークアウトの開始時刻つき）を種目ごとにまとめる。
 * 同期のたびに呼ぶので、getCurrentBests と同じく JOIN 1 回で取る
 */
async function loadCompletedSets(
  userId: string,
  exerciseIds: string[],
): Promise<Map<string, HistorySet[]>> {
  const rows = await db.$queryRaw<
    (SetValues & {
      id: string;
      exerciseId: string;
      workoutId: string;
      startedAt: Date;
    })[]
  >`
    SELECT
      s.id AS id,
      we.exercise_id AS exerciseId,
      w.id AS workoutId,
      w.started_at AS startedAt,
      CAST(s.weight_kg AS DOUBLE) AS weightKg,
      s.reps AS reps,
      s.duration_seconds AS durationSeconds
    FROM workout_sets s
    JOIN workout_exercises we ON we.id = s.workout_exercise_id
    JOIN workouts w ON w.id = we.workout_id
    WHERE w.user_id = ${userId}
      AND s.completed_at IS NOT NULL
      AND we.exercise_id IN (${Prisma.join(exerciseIds)})`;
  const byExercise = new Map<string, HistorySet[]>();
  for (const row of rows) {
    const list = byExercise.get(row.exerciseId) ?? [];
    list.push({
      ...toRecordSet(row),
      id: row.id,
      workoutId: row.workoutId,
      startedAt: row.startedAt,
    });
    byExercise.set(row.exerciseId, list);
  }
  return byExercise;
}

/** SQL で取ったセットの値（重量は CAST で数値にしてある） */
type SetValues = {
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
};

function toRecordSet(row: {
  weightKg: number | { toString(): string } | null;
  reps: number | null;
  durationSeconds: number | null;
}): RecordSet {
  return {
    // findMany では重量が Decimal で返るので数値に直す（SQL で取った値は数値のまま）
    weightKg: row.weightKg === null ? null : Number(row.weightKg),
    // SQL で取ると、MySQL の整数が BigInt で返ることがあるので数値にそろえる
    reps: row.reps === null ? null : Number(row.reps),
    durationSeconds:
      row.durationSeconds === null ? null : Number(row.durationSeconds),
  };
}
