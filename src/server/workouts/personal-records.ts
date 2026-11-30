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
  const rows = await db.workoutSet.findMany({
    where: {
      completedAt: { not: null },
      workoutExercise: {
        workout: { userId, finishedAt: { not: null } },
        exercise: { kind: { not: "CARDIO" } },
      },
    },
    select: {
      weightKg: true,
      reps: true,
      durationSeconds: true,
      workoutExercise: {
        select: { exerciseId: true, exercise: { select: { kind: true } } },
      },
    },
  });
  const byExercise = new Map<string, ExerciseBests>();
  for (const row of rows) {
    const { exerciseId } = row.workoutExercise;
    const kind = row.workoutExercise.exercise.kind as ExerciseKind;
    const current = byExercise.get(exerciseId) ?? {
      exerciseId,
      kind,
      bests: emptyBests(),
    };
    current.bests = addSetToBests(current.bests, kind, toRecordSet(row));
    byExercise.set(exerciseId, current);
  }
  return [...byExercise.values()];
}

/** 指定した種目の、本人の完了済みセット（ワークアウトの開始時刻つき）を種目ごとにまとめる */
async function loadCompletedSets(
  userId: string,
  exerciseIds: string[],
): Promise<Map<string, HistorySet[]>> {
  const rows = await db.workoutSet.findMany({
    where: {
      completedAt: { not: null },
      workoutExercise: {
        exerciseId: { in: exerciseIds },
        workout: { userId },
      },
    },
    select: {
      id: true,
      weightKg: true,
      reps: true,
      durationSeconds: true,
      workoutExercise: {
        select: {
          exerciseId: true,
          workout: { select: { id: true, startedAt: true } },
        },
      },
    },
  });
  const byExercise = new Map<string, HistorySet[]>();
  for (const row of rows) {
    const { exerciseId, workout } = row.workoutExercise;
    const list = byExercise.get(exerciseId) ?? [];
    list.push({
      ...toRecordSet(row),
      id: row.id,
      workoutId: workout.id,
      startedAt: workout.startedAt,
    });
    byExercise.set(exerciseId, list);
  }
  return byExercise;
}

function toRecordSet(row: {
  weightKg: { toString(): string } | null;
  reps: number | null;
  durationSeconds: number | null;
}): RecordSet {
  return {
    // 重量は Decimal で返るので数値に直す
    weightKg: row.weightKg === null ? null : Number(row.weightKg),
    reps: row.reps,
    durationSeconds: row.durationSeconds,
  };
}
