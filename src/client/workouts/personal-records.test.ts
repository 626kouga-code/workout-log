import { describe, expect, it } from "vitest";
import { addSetToBests, emptyBests } from "@/lib/personal-records";
import type { LocalSet } from "./local-db";
import { personalRecordTypes } from "./personal-records";

const STAMP = "2026-11-30T10:00:00.000Z";

const set = (overrides: Partial<LocalSet> = {}): LocalSet => ({
  id: "set-1",
  workoutExerciseId: "we-1",
  sortOrder: 0,
  weightKg: 82.5,
  reps: 8,
  durationSeconds: null,
  distanceM: null,
  completedAt: STAMP,
  clientUpdatedAt: STAMP,
  ...overrides,
});

/** 前のワークアウト：80kg×8 */
const bests = addSetToBests(emptyBests(), "WEIGHT", {
  weightKg: 80,
  reps: 8,
  durationSeconds: null,
});

describe("personalRecordTypes", () => {
  it("サーバーの判定がなければ、端末の自己ベストと比べる", () => {
    expect(personalRecordTypes("WEIGHT", bests, set(), undefined)).toEqual([
      "maxWeight",
      "estimated1rm",
    ]);
  });

  it("サーバーの判定があり、そのあとセットを変えていなければ、サーバーの判定を使う", () => {
    const server = { setId: "set-1", types: [], clientUpdatedAt: STAMP };
    expect(personalRecordTypes("WEIGHT", bests, set(), server)).toEqual([]);
  });

  it("サーバーに送ったあとでセットを変えていたら、端末の判定に戻る", () => {
    const server = {
      setId: "set-1",
      types: [],
      clientUpdatedAt: "2026-11-30T09:59:00.000Z",
    };
    expect(personalRecordTypes("WEIGHT", bests, set(), server)).toEqual([
      "maxWeight",
      "estimated1rm",
    ]);
  });

  it("未完了のセット・種別が分からないときは出さない", () => {
    expect(
      personalRecordTypes("WEIGHT", bests, set({ completedAt: null }), {
        setId: "set-1",
        types: ["maxWeight"],
        clientUpdatedAt: STAMP,
      }),
    ).toEqual([]);
    expect(personalRecordTypes(undefined, bests, set(), undefined)).toEqual([]);
  });
});
