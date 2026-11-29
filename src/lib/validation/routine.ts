import { z } from "zod";
import { isId } from "@/lib/id";
import { REPS_MAX, REST_MAX_SECONDS, WEIGHT_MAX_KG } from "./workout-sync";

/**
 * メニューの作成・更新（F-20、createRoutine・updateRoutine）。
 * 更新でも全体（名前と、並び順どおりの項目すべて）を送り、項目はまとめて置き換える。
 * 並び順は配列の順番で表す。
 * 種目の種別に合っているか（回数を使う種目か など）は、種目を読むサービス側で確かめる。
 */

export const ROUTINE_NAME_MAX_LENGTH = 30;
export const ROUTINE_ITEMS_MAX = 20;
export const TARGET_SETS_MAX = 20;
export const DEFAULT_REST_SECONDS = 90;

const idSchema = z.string().refine(isId, "ID の形式が正しくありません");

export const routineItemSchema = z.object({
  exerciseId: idSchema,
  targetSets: z
    .int("セット数を入力してください")
    .min(1, "セット数は 1 以上です")
    .max(TARGET_SETS_MAX, `セット数は ${TARGET_SETS_MAX} までです`),
  targetReps: z
    .int("回数を入力してください")
    .min(1, "回数は 1 回以上です")
    .max(REPS_MAX, `回数は ${REPS_MAX} 回までです`)
    .nullable(),
  targetWeightKg: z
    .number()
    .min(0, "重量は 0kg 以上です")
    .max(WEIGHT_MAX_KG, `重量は ${WEIGHT_MAX_KG}kg までです`)
    .refine((value) => Number.isInteger(value * 4), "重量は 0.25kg 刻みです")
    .nullable(),
  restSeconds: z
    .int("休憩秒数を入力してください")
    .min(0, "休憩秒数は 0 秒以上です")
    .max(REST_MAX_SECONDS, `休憩秒数は ${REST_MAX_SECONDS} 秒までです`)
    .default(DEFAULT_REST_SECONDS),
});

export const routineSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "メニュー名を入力してください")
    .max(
      ROUTINE_NAME_MAX_LENGTH,
      `メニュー名は ${ROUTINE_NAME_MAX_LENGTH} 文字以内です`,
    ),
  items: z
    .array(routineItemSchema)
    .min(1, "種目を 1 つ以上追加してください")
    .max(ROUTINE_ITEMS_MAX, `種目は ${ROUTINE_ITEMS_MAX} 個までです`),
});

export type RoutineInput = z.input<typeof routineSchema>;
export type RoutineData = z.output<typeof routineSchema>;
