import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bodyWeightSchema, targetWeightSchema } from "./body-weight";

// 日本時間の 2026-12-05
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-05T03:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const parse = (input: Record<string, unknown>) =>
  bodyWeightSchema.safeParse({
    measuredOn: "2026-12-05",
    weightKg: "60.5",
    bodyFatPct: "",
    ...input,
  });

const firstMessage = (result: ReturnType<typeof parse>) =>
  result.success ? null : result.error.issues[0].message;

describe("bodyWeightSchema（F-40）", () => {
  it("入力欄の文字列を数値にし、体脂肪率の空欄は null にする", () => {
    const result = parse({});
    expect(result.success && result.data).toEqual({
      measuredOn: "2026-12-05",
      weightKg: 60.5,
      bodyFatPct: null,
    });
  });

  it("数値のままでも受け付ける（Server Action）", () => {
    const result = parse({ weightKg: 60.5, bodyFatPct: 15.2 });
    expect(result.success && result.data.bodyFatPct).toBe(15.2);
  });

  it("体重は 20.0〜300.0kg、0.1kg 刻み", () => {
    expect(parse({ weightKg: "20" }).success).toBe(true);
    expect(parse({ weightKg: "300.0" }).success).toBe(true);
    expect(firstMessage(parse({ weightKg: "19.9" }))).toBe(
      "体重は 20kg 以上です",
    );
    expect(firstMessage(parse({ weightKg: "300.1" }))).toBe(
      "体重は 300kg までです",
    );
    expect(firstMessage(parse({ weightKg: "60.25" }))).toBe(
      "体重は 0.1kg 刻みです",
    );
    expect(firstMessage(parse({ weightKg: "" }))).toBe(
      "体重を入力してください",
    );
    expect(firstMessage(parse({ weightKg: "abc" }))).toBe(
      "体重を入力してください",
    );
  });

  it("体脂肪率は任意で、1.0〜70.0%、0.1% 刻み", () => {
    expect(parse({ bodyFatPct: "1.0" }).success).toBe(true);
    expect(parse({ bodyFatPct: "70" }).success).toBe(true);
    expect(firstMessage(parse({ bodyFatPct: "0.9" }))).toBe(
      "体脂肪率は 1% 以上です",
    );
    expect(firstMessage(parse({ bodyFatPct: "70.1" }))).toBe(
      "体脂肪率は 70% までです",
    );
    expect(firstMessage(parse({ bodyFatPct: "15.55" }))).toBe(
      "体脂肪率は 0.1% 刻みです",
    );
  });

  it("日付は実在する日付で、日本時間の今日まで（未来は不可）", () => {
    expect(parse({ measuredOn: "2026-12-04" }).success).toBe(true);
    expect(firstMessage(parse({ measuredOn: "2026-12-06" }))).toBe(
      "未来の日付は記録できません",
    );
    expect(firstMessage(parse({ measuredOn: "2026-02-30" }))).toBe(
      "日付を入力してください",
    );
  });
});

describe("targetWeightSchema（F-42）", () => {
  it("空欄・null は解除（null）、それ以外は体重と同じ範囲", () => {
    expect(targetWeightSchema.parse({ targetWeightKg: "" })).toEqual({
      targetWeightKg: null,
    });
    expect(targetWeightSchema.parse({ targetWeightKg: null })).toEqual({
      targetWeightKg: null,
    });
    expect(targetWeightSchema.parse({ targetWeightKg: "58.5" })).toEqual({
      targetWeightKg: 58.5,
    });
    expect(targetWeightSchema.safeParse({ targetWeightKg: "15" }).success).toBe(
      false,
    );
  });
});
