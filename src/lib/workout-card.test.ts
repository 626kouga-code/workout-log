import { describe, expect, it } from "vitest";
import {
  describeCardSet,
  summarizeCardSets,
  type CardSet,
} from "./workout-card";

const set = (values: Partial<CardSet>): CardSet => ({
  weightKg: null,
  reps: null,
  durationSeconds: null,
  distanceM: null,
  ...values,
});

describe("ワークアウトのカードのまとめ（F-52）", () => {
  it("続けて同じ重量×回数のセットを「× 3 セット」とまとめる", () => {
    const sets = [1, 2, 3].map(() => set({ weightKg: 80, reps: 8 }));
    expect(summarizeCardSets("WEIGHT", sets)).toBe("80kg × 8 回 × 3 セット");
  });

  it("値が違えば並べ、離れた同じ値はまとめない", () => {
    expect(
      summarizeCardSets("WEIGHT", [
        set({ weightKg: 60, reps: 10 }),
        set({ weightKg: 62.5, reps: 8 }),
        set({ weightKg: 62.5, reps: 8 }),
        set({ weightKg: 60, reps: 10 }),
      ]),
    ).toBe("60kg × 10 回、62.5kg × 8 回 × 2 セット、60kg × 10 回");
  });

  it("種別ごとに使う項目で書く", () => {
    expect(describeCardSet("BODYWEIGHT", set({ reps: 12 }))).toBe("12 回");
    expect(describeCardSet("BODYWEIGHT", set({ weightKg: 10, reps: 8 }))).toBe(
      "10kg × 8 回",
    );
    expect(describeCardSet("TIMED", set({ durationSeconds: 90 }))).toBe("1:30");
    expect(
      describeCardSet(
        "CARDIO",
        set({ distanceM: 5000, durationSeconds: 1800 }),
      ),
    ).toBe("5km・30分");
  });

  it("値のないセットは数えず、セットがなければ空文字", () => {
    expect(summarizeCardSets("WEIGHT", [set({})])).toBe("");
    expect(summarizeCardSets("WEIGHT", [])).toBe("");
  });
});
