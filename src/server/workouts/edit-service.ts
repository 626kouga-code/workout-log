import "server-only";
import { AppError } from "@/lib/errors";
import type { ExerciseKind } from "@/lib/exercise";
import type { WorkoutEdit } from "@/lib/validation/workout-edit";
import { checkSetForKind } from "@/lib/workout-set";
import { db } from "@/server/db";
import { listDescendants, remember } from "./deleted-records";

/**
 * 終了済みのワークアウトの表示・編集・削除（F-14、S-18）。
 * 本人の終了済みのものだけを扱う。他人のもの・存在しないもの・記録中のものは、
 * 区別せずに NOT_FOUND にする（他人のワークアウトがあることを知らせないため）。
 *
 * 記録中のデータの同期（sync-service）とぶつからないよう、
 * - 書き換えた行は clientUpdatedAt を今の時刻にする（端末に残っていた古い変更は無視される）
 * - 消した行は DeletedRecord に覚えておく（古い変更で復活しない）
 */

const WORKOUT_NOT_FOUND = "ワークアウトが見つかりませんでした";

export type WorkoutDetailSet = {
  id: string;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
  completed: boolean;
};

export type WorkoutDetail = {
  id: string;
  /** 実施日（日本時間の日付 "YYYY-MM-DD"） */
  performedOn: string;
  /** ISO 8601 */
  startedAt: string;
  finishedAt: string;
  note: string;
  exercises: {
    /** ワークアウトの種目の ID */
    id: string;
    name: string;
    kind: ExerciseKind;
    sets: WorkoutDetailSet[];
  }[];
};

const toDateOnly = (date: string) => new Date(`${date}T00:00:00.000Z`);

/** 本人の終了済みワークアウトだけを探す条件 */
const ownFinished = (userId: string, id: string) => ({
  id,
  userId,
  finishedAt: { not: null },
});

export async function getWorkoutDetail(
  userId: string,
  workoutId: string,
): Promise<WorkoutDetail> {
  const row = await db.workout.findFirst({
    where: ownFinished(userId, workoutId),
    select: {
      id: true,
      performedOn: true,
      startedAt: true,
      finishedAt: true,
      note: true,
      exercises: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          id: true,
          exercise: { select: { name: true, kind: true } },
          sets: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            select: {
              id: true,
              weightKg: true,
              reps: true,
              durationSeconds: true,
              distanceM: true,
              completedAt: true,
            },
          },
        },
      },
    },
  });
  if (!row || !row.finishedAt)
    throw new AppError("NOT_FOUND", WORKOUT_NOT_FOUND);

  return {
    id: row.id,
    performedOn: row.performedOn.toISOString().slice(0, 10),
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt.toISOString(),
    note: row.note,
    exercises: row.exercises.map((we) => ({
      id: we.id,
      name: we.exercise.name,
      kind: we.exercise.kind as ExerciseKind,
      sets: we.sets.map((set) => ({
        id: set.id,
        weightKg: set.weightKg === null ? null : Number(set.weightKg),
        reps: set.reps,
        durationSeconds: set.durationSeconds,
        distanceM: set.distanceM,
        completed: set.completedAt !== null,
      })),
    })),
  };
}

/**
 * 実施日・メモ・セットの値を直す。入力に含まれない種目・セットは削除する。
 * 種目・セットの追加と並べ替えはしない（入力の ID は、すべてこのワークアウトのものでなければならない）。
 */
export async function updateWorkout(
  userId: string,
  workoutId: string,
  input: WorkoutEdit,
  now: Date = new Date(),
): Promise<void> {
  await db.$transaction(async (tx) => {
    const workout = await tx.workout.findFirst({
      where: ownFinished(userId, workoutId),
      select: {
        exercises: {
          select: {
            id: true,
            exercise: { select: { kind: true } },
            sets: { select: { id: true, completedAt: true } },
          },
        },
      },
    });
    if (!workout) throw new AppError("NOT_FOUND", WORKOUT_NOT_FOUND);

    const existing = new Map(workout.exercises.map((we) => [we.id, we]));
    const keptExerciseIds = new Set<string>();
    const keptSetIds = new Set<string>();

    // 入力を確かめる：このワークアウトの種目・セットか、値が種別に合っているか
    input.exercises.forEach((inputExercise, i) => {
      const we = existing.get(inputExercise.id);
      if (!we || keptExerciseIds.has(we.id)) {
        throw new AppError("VALIDATION_ERROR", "種目の指定が正しくありません");
      }
      keptExerciseIds.add(we.id);
      const sets = new Map(we.sets.map((set) => [set.id, set]));
      inputExercise.sets.forEach((inputSet, j) => {
        const set = sets.get(inputSet.id);
        if (!set || keptSetIds.has(set.id)) {
          throw new AppError(
            "VALIDATION_ERROR",
            "セットの指定が正しくありません",
          );
        }
        keptSetIds.add(set.id);
        const problem = checkSetForKind(
          we.exercise.kind as ExerciseKind,
          inputSet,
          set.completedAt !== null,
        );
        if (problem) {
          throw new AppError("VALIDATION_ERROR", problem, {
            [`exercises.${i}.sets.${j}`]: [problem],
          });
        }
      });
    });

    // 入力にない種目（とそのセット）・セットを消す
    const removedExercises = workout.exercises.filter(
      (we) => !keptExerciseIds.has(we.id),
    );
    const removedSetIds = workout.exercises
      .filter((we) => keptExerciseIds.has(we.id))
      .flatMap((we) => we.sets.map((set) => set.id))
      .filter((id) => !keptSetIds.has(id));
    const records = [
      ...(
        await Promise.all(
          removedExercises.map(async (we) => [
            { entity: "workoutExercise" as const, id: we.id },
            ...(await listDescendants(tx, "workoutExercise", we.id)),
          ]),
        )
      ).flat(),
      ...removedSetIds.map((id) => ({ entity: "set" as const, id })),
    ];
    if (removedExercises.length > 0) {
      await tx.workoutExercise.deleteMany({
        where: { id: { in: removedExercises.map((we) => we.id) } },
      });
    }
    if (removedSetIds.length > 0) {
      await tx.workoutSet.deleteMany({ where: { id: { in: removedSetIds } } });
    }
    await remember(tx, userId, records, now);

    // 残りを書き換える
    await tx.workout.update({
      where: { id: workoutId },
      data: {
        performedOn: toDateOnly(input.performedOn),
        note: input.note,
        clientUpdatedAt: now,
      },
    });
    for (const inputExercise of input.exercises) {
      for (const set of inputExercise.sets) {
        await tx.workoutSet.update({
          where: { id: set.id },
          data: {
            weightKg: set.weightKg,
            reps: set.reps,
            durationSeconds: set.durationSeconds,
            distanceM: set.distanceM,
            clientUpdatedAt: now,
          },
        });
      }
    }
  });
}

/**
 * ワークアウトを、種目・セットごと削除する。
 * TODO(#22): 投稿に添付されていれば、投稿は残して添付だけを外す（投稿は M6 で作る）
 */
export async function deleteWorkout(
  userId: string,
  workoutId: string,
  now: Date = new Date(),
): Promise<void> {
  await db.$transaction(async (tx) => {
    const workout = await tx.workout.findFirst({
      where: ownFinished(userId, workoutId),
      select: { id: true },
    });
    if (!workout) throw new AppError("NOT_FOUND", WORKOUT_NOT_FOUND);
    const records = [
      { entity: "workout" as const, id: workoutId },
      ...(await listDescendants(tx, "workout", workoutId)),
    ];
    // 種目・セットは外部キーの CASCADE で一緒に消える
    await tx.workout.delete({ where: { id: workoutId } });
    await remember(tx, userId, records, now);
  });
}
