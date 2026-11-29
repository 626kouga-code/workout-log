import { describe, expect, it } from "vitest";
import { routineSchema } from "./routine";

const ID = "01a21000-8800-7000-8000-000000000000";

const item = (override: Record<string, unknown> = {}) => ({
  exerciseId: ID,
  targetSets: 3,
  targetReps: 10,
  targetWeightKg: 60,
  restSeconds: 90,
  ...override,
});

const valid = (override: Record<string, unknown> = {}) => ({
  name: "胸の日",
  items: [item()],
  ...override,
});

const isValid = (input: unknown) => routineSchema.safeParse(input).success;

describe("routineSchema", () => {
  it("名前と項目を受け取る", () => {
    expect(routineSchema.parse(valid())).toEqual(valid());
  });

  it("名前の前後の空白は取り除く", () => {
    expect(routineSchema.parse(valid({ name: "  胸の日 " })).name).toBe(
      "胸の日",
    );
  });

  it("休憩秒数を省くと 90 秒", () => {
    const withoutRest: Record<string, unknown> = item();
    delete withoutRest.restSeconds;
    expect(
      routineSchema.parse(valid({ items: [withoutRest] })).items[0].restSeconds,
    ).toBe(90);
  });

  it("回数・重量は空（null）でもよい（有酸素や目標重量なし）", () => {
    expect(
      isValid(
        valid({ items: [item({ targetReps: null, targetWeightKg: null })] }),
      ),
    ).toBe(true);
  });

  describe("名前の長さ", () => {
    it.each([
      [1, true],
      [30, true],
      [31, false],
    ])("%i 文字 → %s", (length, expected) => {
      expect(isValid(valid({ name: "あ".repeat(length) }))).toBe(expected);
    });

    it("空・空白だけは不正", () => {
      expect(isValid(valid({ name: "" }))).toBe(false);
      expect(isValid(valid({ name: "   " }))).toBe(false);
    });
  });

  describe("項目の数", () => {
    it.each([
      [0, false],
      [1, true],
      [20, true],
      [21, false],
    ])("%i 種目 → %s", (count, expected) => {
      expect(
        isValid(valid({ items: Array.from({ length: count }, () => item()) })),
      ).toBe(expected);
    });
  });

  describe("目標値の範囲", () => {
    it.each([
      ["セット数 0", { targetSets: 0 }, false],
      ["セット数 1", { targetSets: 1 }, true],
      ["セット数 20", { targetSets: 20 }, true],
      ["セット数 21", { targetSets: 21 }, false],
      ["セット数 2.5", { targetSets: 2.5 }, false],
      ["回数 0", { targetReps: 0 }, false],
      ["回数 1", { targetReps: 1 }, true],
      ["回数 999", { targetReps: 999 }, true],
      ["回数 1000", { targetReps: 1000 }, false],
      ["重量 0kg", { targetWeightKg: 0 }, true],
      ["重量 -0.25kg", { targetWeightKg: -0.25 }, false],
      ["重量 999.75kg", { targetWeightKg: 999.75 }, true],
      ["重量 1000kg", { targetWeightKg: 1000 }, false],
      ["重量 60.25kg", { targetWeightKg: 60.25 }, true],
      ["重量 60.1kg（0.25kg 刻みでない）", { targetWeightKg: 60.1 }, false],
      ["休憩 0 秒", { restSeconds: 0 }, true],
      ["休憩 -1 秒", { restSeconds: -1 }, false],
      ["休憩 3600 秒", { restSeconds: 3600 }, true],
      ["休憩 3601 秒", { restSeconds: 3601 }, false],
      ["種目 ID の形式が違う", { exerciseId: "bench" }, false],
    ])("%s → %s", (_, override, expected) => {
      expect(isValid(valid({ items: [item(override)] }))).toBe(expected);
    });
  });

  it("項目のエラーは「items.番号.項目名」で分かる", () => {
    const result = routineSchema.safeParse(
      valid({ items: [item(), item({ targetSets: 0 })] }),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["items", 1, "targetSets"]);
  });
});
