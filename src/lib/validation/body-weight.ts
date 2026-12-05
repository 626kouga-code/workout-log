import { z } from "zod";
import { isDateString, jstToday } from "@/lib/date";

/**
 * 体重の記録（F-40）と目標体重（F-42）の入力。画面とサーバーで同じものを使う。
 * 画面の入力欄は文字列、Server Action は数値で受けるので、どちらも受け付ける
 * （空欄・null は「未入力」）。
 */

export const BODY_WEIGHT_MIN_KG = 20;
export const BODY_WEIGHT_MAX_KG = 300;
export const BODY_FAT_MIN_PCT = 1;
export const BODY_FAT_MAX_PCT = 70;

/** 入力欄の文字列か数値を、数値（未入力なら null）にする */
const optionalNumber = z
  .union([z.string(), z.number(), z.null()])
  .transform((value) =>
    value === null || (typeof value === "string" && value.trim() === "")
      ? null
      : Number(value),
  );

/** 0.1 刻みか（浮動小数点の誤差を見込んで、10 倍して整数に近いかで判定する） */
const isTenth = (value: number) =>
  Math.abs(value * 10 - Math.round(value * 10)) < 1e-9;

const weightKg = (label: string) =>
  z
    .number({ error: `${label}を入力してください` })
    .min(BODY_WEIGHT_MIN_KG, `${label}は ${BODY_WEIGHT_MIN_KG}kg 以上です`)
    .max(BODY_WEIGHT_MAX_KG, `${label}は ${BODY_WEIGHT_MAX_KG}kg までです`)
    .refine(isTenth, `${label}は 0.1kg 刻みです`);

export const bodyWeightSchema = z.object({
  /** 測定日（日本時間の日付 "YYYY-MM-DD"）。未来の日付は記録できない */
  measuredOn: z
    .string()
    .refine(isDateString, "日付を入力してください")
    .refine((date) => date <= jstToday(), "未来の日付は記録できません"),
  weightKg: optionalNumber.pipe(weightKg("体重")),
  bodyFatPct: optionalNumber.pipe(
    z
      .number({ error: "体脂肪率は数字で入力してください" })
      .min(BODY_FAT_MIN_PCT, `体脂肪率は ${BODY_FAT_MIN_PCT}% 以上です`)
      .max(BODY_FAT_MAX_PCT, `体脂肪率は ${BODY_FAT_MAX_PCT}% までです`)
      .refine(isTenth, "体脂肪率は 0.1% 刻みです")
      .nullable(),
  ),
});

export type BodyWeightInput = z.input<typeof bodyWeightSchema>;
export type BodyWeightData = z.output<typeof bodyWeightSchema>;

/** 目標体重。未入力（null）なら解除する */
export const targetWeightSchema = z.object({
  targetWeightKg: optionalNumber.pipe(weightKg("目標体重").nullable()),
});

export type TargetWeightInput = z.input<typeof targetWeightSchema>;
export type TargetWeightData = z.output<typeof targetWeightSchema>;
