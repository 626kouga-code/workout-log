import { z } from "zod";
import { BODY_PARTS } from "@/lib/exercise";
import { isId } from "@/lib/id";

/**
 * 履歴（F-15）の絞り込みと、カレンダーの月の指定。
 * GET /api/workouts のクエリと、記録トップ（S-10）の URL の両方で使う。
 */

/** 空文字は「指定なし」として扱う（<select> の「すべて」が空文字を送るため） */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    schema.optional(),
  );

export const historyFilterSchema = z.object({
  exerciseId: optional(z.string().refine(isId, "種目の指定が正しくありません")),
  bodyPart: optional(
    z.enum(BODY_PARTS, { error: "部位の指定が正しくありません" }),
  ),
});

export type HistoryFilter = z.infer<typeof historyFilterSchema>;

/** 月 "YYYY-MM"（2000〜2099 年） */
export const monthSchema = z
  .string()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "月の形式が正しくありません");

/** URL の ?month= を読む。なければ・不正なら null（呼び出し側で今月にする） */
export function parseMonth(value: unknown): string | null {
  const parsed = monthSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
