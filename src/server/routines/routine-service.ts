import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import {
  EXERCISE_KIND_LABELS,
  type ExerciseItem,
  type ExerciseKind,
} from "@/lib/exercise";
import { newId } from "@/lib/id";
import type { RoutineData } from "@/lib/validation/routine";
import { SET_RULES } from "@/lib/workout-set";
import { db } from "@/server/db";
import { toItem } from "@/server/exercises/exercise-service";

/**
 * メニューの一覧・作成・更新・削除（F-20、S-15・S-16）。
 * 本人のメニューだけを扱う。他人のもの・存在しないものは区別せずに NOT_FOUND にする
 * （他人のメニューがあることを知らせないため）。
 */

const ROUTINE_NOT_FOUND = "メニューが見つかりませんでした";

export type RoutineDetailItem = {
  exerciseId: string;
  exerciseName: string;
  kind: ExerciseKind;
  targetSets: number;
  targetReps: number | null;
  targetWeightKg: number | null;
  restSeconds: number;
};

export type RoutineDetail = {
  id: string;
  name: string;
  items: RoutineDetailItem[];
};

/**
 * メニューから開始するためのデータ（F-21）。端末にも保存して、圏外でも開始できるようにする。
 * 種目は情報を丸ごと持たせる（非表示にした種目でも、記録画面で名前と種別が分かるように）。
 */
export type OfflineRoutine = {
  id: string;
  name: string;
  items: {
    exercise: ExerciseItem;
    targetSets: number;
    targetReps: number | null;
    targetWeightKg: number | null;
    restSeconds: number;
  }[];
};

/** 本人のメニューを、項目つき・並び順どおりに（更新の新しい順）。一覧（S-15）と端末用データで使う */
export async function listRoutineDetails(
  userId: string,
): Promise<OfflineRoutine[]> {
  const rows = await db.routine.findMany({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      name: true,
      items: {
        orderBy: { sortOrder: "asc" },
        select: {
          targetSets: true,
          targetReps: true,
          targetWeightKg: true,
          restSeconds: true,
          exercise: {
            select: {
              id: true,
              userId: true,
              name: true,
              bodyPart: true,
              kind: true,
              hiddenAt: true,
            },
          },
        },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    items: row.items.map((item) => ({
      exercise: toItem(item.exercise),
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      targetWeightKg:
        item.targetWeightKg === null ? null : Number(item.targetWeightKg),
      restSeconds: item.restSeconds,
    })),
  }));
}

export async function getRoutine(
  userId: string,
  routineId: string,
): Promise<RoutineDetail> {
  const row = await db.routine.findFirst({
    where: { id: routineId, userId },
    select: {
      id: true,
      name: true,
      items: {
        orderBy: { sortOrder: "asc" },
        select: {
          exerciseId: true,
          targetSets: true,
          targetReps: true,
          targetWeightKg: true,
          restSeconds: true,
          exercise: { select: { name: true, kind: true } },
        },
      },
    },
  });
  if (!row) throw new AppError("NOT_FOUND", ROUTINE_NOT_FOUND);
  return {
    id: row.id,
    name: row.name,
    items: row.items.map((item) => ({
      exerciseId: item.exerciseId,
      exerciseName: item.exercise.name,
      kind: item.exercise.kind as ExerciseKind,
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      targetWeightKg:
        item.targetWeightKg === null ? null : Number(item.targetWeightKg),
      restSeconds: item.restSeconds,
    })),
  };
}

/** メニューを作り、その ID を返す */
export async function createRoutine(
  userId: string,
  input: RoutineData,
): Promise<string> {
  const id = newId();
  await db.$transaction(async (tx) => {
    await assertItemsUsable(tx, userId, input);
    await tx.routine.create({
      data: {
        id,
        userId,
        name: input.name,
        items: { create: toItemRows(input) },
      },
    });
  });
  return id;
}

/** 名前を変え、項目をまとめて置き換える */
export async function updateRoutine(
  userId: string,
  routineId: string,
  input: RoutineData,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const routine = await tx.routine.findFirst({
      where: { id: routineId, userId },
      select: { id: true },
    });
    if (!routine) throw new AppError("NOT_FOUND", ROUTINE_NOT_FOUND);
    await assertItemsUsable(tx, userId, input);
    await tx.routineItem.deleteMany({ where: { routineId } });
    await tx.routine.update({
      where: { id: routineId },
      data: { name: input.name, items: { create: toItemRows(input) } },
    });
  });
}

export async function deleteRoutine(
  userId: string,
  routineId: string,
): Promise<void> {
  // 項目は外部キーの ON DELETE CASCADE で一緒に消える
  const { count } = await db.routine.deleteMany({
    where: { id: routineId, userId },
  });
  if (count === 0) throw new AppError("NOT_FOUND", ROUTINE_NOT_FOUND);
}

const toItemRows = (input: RoutineData) =>
  input.items.map((item, index) => ({
    id: newId(),
    exerciseId: item.exerciseId,
    sortOrder: index,
    targetSets: item.targetSets,
    targetReps: item.targetReps,
    targetWeightKg: item.targetWeightKg,
    restSeconds: item.restSeconds,
  }));

/**
 * 項目の種目が使えるか（プリセットか本人の種目か）、目標値が種目の種別に合っているかを確かめる。
 * 非表示にした種目も、既存のメニューに残せるよう使えることにする。
 */
async function assertItemsUsable(
  tx: Prisma.TransactionClient,
  userId: string,
  input: RoutineData,
): Promise<void> {
  const ids = [...new Set(input.items.map((item) => item.exerciseId))];
  const exercises = await tx.exercise.findMany({
    where: { id: { in: ids }, OR: [{ userId: null }, { userId }] },
    select: { id: true, kind: true },
  });
  const kinds = new Map(
    exercises.map((e) => [e.id, e.kind as ExerciseKind] as const),
  );

  const fieldErrors: Record<string, string[]> = {};
  input.items.forEach((item, i) => {
    const kind = kinds.get(item.exerciseId);
    if (!kind) {
      fieldErrors[`items.${i}.exerciseId`] = ["種目が見つかりませんでした"];
      return;
    }
    const allowed = SET_RULES[kind].allowed;
    const label = EXERCISE_KIND_LABELS[kind];
    if (allowed.includes("reps") && item.targetReps === null) {
      fieldErrors[`items.${i}.targetReps`] = ["回数を入力してください"];
    }
    if (!allowed.includes("reps") && item.targetReps !== null) {
      fieldErrors[`items.${i}.targetReps`] = [
        `${label}の種目には回数を設定できません`,
      ];
    }
    if (!allowed.includes("weightKg") && item.targetWeightKg !== null) {
      fieldErrors[`items.${i}.targetWeightKg`] = [
        `${label}の種目には重量を設定できません`,
      ];
    }
  });
  if (Object.keys(fieldErrors).length > 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      Object.values(fieldErrors)[0][0],
      fieldErrors,
    );
  }
}
