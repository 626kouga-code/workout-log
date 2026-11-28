import { z } from "zod";
import { isDateString } from "@/lib/date";
import { isId } from "@/lib/id";
import { NOTE_MAX_LENGTH, setDataSchema } from "./workout-sync";

/**
 * 終了済みのワークアウトの編集（F-14、updateWorkout）。
 * 編集後の全体（実施日・メモ・残す種目とセットの値）を送る。
 * 入力に含まれない種目・セットは削除する。セット・種目の追加と並べ替えはここではしない。
 */

const idSchema = z.string().refine(isId, "ID の形式が正しくありません");

/** セットの値の範囲は、記録中の同期と同じ */
const setValuesSchema = setDataSchema.pick({
  weightKg: true,
  reps: true,
  durationSeconds: true,
  distanceM: true,
});

export const workoutEditSchema = z.object({
  /** 実施日（日本時間の日付 "YYYY-MM-DD"） */
  performedOn: z.string().refine(isDateString, "日付を入力してください"),
  note: z
    .string()
    .max(NOTE_MAX_LENGTH, `メモは ${NOTE_MAX_LENGTH} 文字以内です`),
  exercises: z
    .array(
      z.object({
        id: idSchema,
        sets: z.array(setValuesSchema.extend({ id: idSchema })).max(100),
      }),
    )
    .max(100),
});

export type WorkoutEditInput = z.input<typeof workoutEditSchema>;
export type WorkoutEdit = z.output<typeof workoutEditSchema>;
