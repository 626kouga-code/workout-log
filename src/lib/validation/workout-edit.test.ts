import { describe, expect, it } from "vitest";
import { workoutEditSchema } from "./workout-edit";

const ID = "01a21000-8800-7000-8000-000000000000";

const valid = () => ({
  performedOn: "2026-11-25",
  note: "",
  exercises: [
    {
      id: ID,
      sets: [
        {
          id: ID,
          weightKg: 80,
          reps: 8,
          durationSeconds: null,
          distanceM: null,
        },
      ],
    },
  ],
});

describe("workoutEditSchema", () => {
  it("実施日・メモ・種目とセットの値を受け取る", () => {
    expect(workoutEditSchema.parse(valid())).toEqual(valid());
  });

  it("種目がなくてもよい（全部消した場合）", () => {
    expect(
      workoutEditSchema.safeParse({ ...valid(), exercises: [] }).success,
    ).toBe(true);
  });

  it.each([
    ["実在しない日付", { performedOn: "2026-02-30" }],
    ["501 文字のメモ", { note: "あ".repeat(501) }],
  ])("%s は不正", (_, override) => {
    expect(
      workoutEditSchema.safeParse({ ...valid(), ...override }).success,
    ).toBe(false);
  });

  it.each([
    ["0.25kg 刻みでない重量", { weightKg: 80.1 }],
    ["0 回", { reps: 0 }],
    ["ID の形でないセット", { id: "abc" }],
  ])("セットの%sは不正", (_, override) => {
    const input = valid();
    input.exercises[0].sets[0] = { ...input.exercises[0].sets[0], ...override };
    expect(workoutEditSchema.safeParse(input).success).toBe(false);
  });
});
