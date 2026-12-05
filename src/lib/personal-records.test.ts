import { describe, expect, it } from "vitest";
import type { ExerciseKind } from "@/lib/exercise";
import {
  addSetToBests,
  addSetToDatedBests,
  emptyBests,
  emptyDatedBests,
  estimateOneRepMax,
  judgeSet,
  type RecordSet,
} from "./personal-records";

const lift = (weightKg: number | null, reps: number | null): RecordSet => ({
  weightKg,
  reps,
  durationSeconds: null,
});

const hold = (weightKg: number | null, durationSeconds: number): RecordSet => ({
  weightKg,
  reps: null,
  durationSeconds,
});

/** 前のワークアウトのセットから自己ベストを作る */
const bestsOf = (kind: ExerciseKind, sets: RecordSet[]) =>
  sets.reduce((bests, set) => addSetToBests(bests, kind, set), emptyBests());

describe("estimateOneRepMax（F-31）", () => {
  it("1 回なら重量そのもの", () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
  });

  it("Epley 式で計算し、小数 2 桁に丸める", () => {
    expect(estimateOneRepMax(80, 8)).toBe(101.33);
    expect(estimateOneRepMax(60, 10)).toBe(80);
  });

  it("12 回までは計算し、13 回以上は使わない", () => {
    expect(estimateOneRepMax(50, 12)).toBe(70);
    expect(estimateOneRepMax(50, 13)).toBeNull();
  });

  it("重量・回数がないとき、0 のときは計算しない", () => {
    expect(estimateOneRepMax(null, 5)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(80, null)).toBeNull();
    expect(estimateOneRepMax(80, 0)).toBeNull();
  });
});

describe("judgeSet（F-32, F-33）", () => {
  it("その種目の初めての記録（比べる相手がない）は自己ベストとして数えない", () => {
    expect(judgeSet(undefined, "WEIGHT", lift(100, 5))).toEqual([]);
    expect(judgeSet(emptyBests(), "WEIGHT", lift(100, 5))).toEqual([]);
  });

  it("前より重ければ、最大重量と推定 1RM を更新する", () => {
    const bests = bestsOf("WEIGHT", [lift(80, 8), lift(70, 10)]);
    expect(judgeSet(bests, "WEIGHT", lift(82.5, 8))).toEqual([
      "maxWeight",
      "estimated1rm",
    ]);
  });

  it("同じ重量で回数が増えれば、回数（と推定 1RM）を更新する", () => {
    const bests = bestsOf("WEIGHT", [lift(80, 8)]);
    expect(judgeSet(bests, "WEIGHT", lift(80, 10))).toEqual([
      "estimated1rm",
      "reps",
    ]);
  });

  it("同じ値は更新としない", () => {
    const bests = bestsOf("WEIGHT", [lift(80, 8)]);
    expect(judgeSet(bests, "WEIGHT", lift(80, 8))).toEqual([]);
  });

  it("回数は重量が完全に一致するセット同士で比べる（初めての重量は回数の更新にしない）", () => {
    const bests = bestsOf("WEIGHT", [lift(80, 8)]);
    expect(judgeSet(bests, "WEIGHT", lift(77.5, 12))).toEqual(["estimated1rm"]);
  });

  it("13 回以上のセットは推定 1RM の比較に使わない（回数の比較には使う）", () => {
    const bests = bestsOf("WEIGHT", [lift(60, 12), lift(60, 15)]);
    expect(bests.estimated1rm).toBe(84);
    expect(judgeSet(bests, "WEIGHT", lift(60, 20))).toEqual(["reps"]);
  });

  it("自重は加重ごとの最大回数だけを数える（加重なしと加重ありは別に比べる）", () => {
    const bests = bestsOf("BODYWEIGHT", [lift(null, 10), lift(10, 5)]);
    expect(judgeSet(bests, "BODYWEIGHT", lift(null, 12))).toEqual(["reps"]);
    expect(judgeSet(bests, "BODYWEIGHT", lift(0, 12))).toEqual(["reps"]);
    expect(judgeSet(bests, "BODYWEIGHT", lift(10, 6))).toEqual(["reps"]);
    // 初めての加重は数えない。自重では最大重量・推定 1RM は数えない
    expect(judgeSet(bests, "BODYWEIGHT", lift(20, 3))).toEqual([]);
  });

  it("時間種目は加重ごとの最長時間を数える", () => {
    const bests = bestsOf("TIMED", [hold(null, 60), hold(5, 30)]);
    expect(judgeSet(bests, "TIMED", hold(null, 75))).toEqual(["duration"]);
    expect(judgeSet(bests, "TIMED", hold(null, 60))).toEqual([]);
    expect(judgeSet(bests, "TIMED", hold(5, 31))).toEqual(["duration"]);
  });

  it("有酸素は自己ベストの対象外", () => {
    const cardio = { weightKg: null, reps: null, durationSeconds: 1800 };
    const bests = bestsOf("CARDIO", [{ ...cardio, durationSeconds: 600 }]);
    expect(bests).toEqual(emptyBests());
    expect(judgeSet(bests, "CARDIO", cardio)).toEqual([]);
  });

  it("addSetToBests は元の自己ベストを変えない", () => {
    const before = bestsOf("WEIGHT", [lift(80, 8)]);
    addSetToBests(before, "WEIGHT", lift(100, 10));
    expect(before).toEqual(bestsOf("WEIGHT", [lift(80, 8)]));
  });
});

describe("addSetToDatedBests（F-32 自己ベスト一覧の達成日）", () => {
  /** [達成日, セット] を古い順に加える */
  const datedBestsOf = (kind: ExerciseKind, sets: [string, RecordSet][]) => {
    const bests = emptyDatedBests();
    for (const [date, set] of sets) addSetToDatedBests(bests, kind, set, date);
    return bests;
  };

  it("重量種目は最大重量・推定 1RM・重量ごとの最大回数を、達成した日つきで持つ", () => {
    const bests = datedBestsOf("WEIGHT", [
      ["2026-11-01", lift(80, 8)],
      ["2026-11-08", lift(85, 3)],
      ["2026-11-15", lift(80, 10)],
    ]);
    expect(bests.maxWeight).toEqual({ value: 85, achievedOn: "2026-11-08" });
    // 80×10 → 106.67、85×3 → 93.5
    expect(bests.estimated1rm).toEqual({
      value: 106.67,
      achievedOn: "2026-11-15",
    });
    expect(bests.repsByWeight).toEqual({
      "80": { value: 10, achievedOn: "2026-11-15" },
      "85": { value: 3, achievedOn: "2026-11-08" },
    });
  });

  it("同じ値に並んだだけでは達成日を変えない（最初に達成した日のまま）", () => {
    const bests = datedBestsOf("WEIGHT", [
      ["2026-11-01", lift(100, 1)],
      ["2026-11-08", lift(100, 1)],
    ]);
    expect(bests.maxWeight?.achievedOn).toBe("2026-11-01");
    expect(bests.repsByWeight["100"].achievedOn).toBe("2026-11-01");
  });

  it("自重は加重ごとの最大回数、時間種目は加重ごとの最長時間を持つ", () => {
    const pullUps = datedBestsOf("BODYWEIGHT", [
      ["2026-11-01", lift(null, 8)],
      ["2026-11-08", lift(10, 5)],
    ]);
    expect(pullUps.maxWeight).toBeNull();
    expect(pullUps.repsByWeight).toEqual({
      "0": { value: 8, achievedOn: "2026-11-01" },
      "10": { value: 5, achievedOn: "2026-11-08" },
    });

    const plank = datedBestsOf("TIMED", [["2026-11-01", hold(null, 90)]]);
    expect(plank.durationByWeight).toEqual({
      "0": { value: 90, achievedOn: "2026-11-01" },
    });
  });

  it("回数のないセット・有酸素は数えない", () => {
    expect(datedBestsOf("WEIGHT", [["2026-11-01", lift(80, 0)]])).toEqual(
      emptyDatedBests(),
    );
    expect(datedBestsOf("CARDIO", [["2026-11-01", hold(null, 1800)]])).toEqual(
      emptyDatedBests(),
    );
  });
});
