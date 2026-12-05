import { describe, expect, it } from "vitest";
import {
  parseProgressRange,
  progressRangeStart,
  summarizeProgress,
  type ProgressSet,
} from "./exercise-progress";

const set = (
  performedOn: string,
  values: Partial<Omit<ProgressSet, "performedOn">>,
): ProgressSet => ({
  performedOn,
  weightKg: null,
  reps: null,
  durationSeconds: null,
  distanceM: null,
  ...values,
});

describe("期間（F-30）", () => {
  it("?range= の値を読み、不正・未指定なら 3 か月", () => {
    expect(parseProgressRange("1m")).toBe("1m");
    expect(parseProgressRange("all")).toBe("all");
    expect(parseProgressRange("2y")).toBe("3m");
    expect(parseProgressRange(undefined)).toBe("3m");
    expect(parseProgressRange(["1m"])).toBe("3m");
  });

  it("期間の最初の日は、今日から 1・3・12 か月前。すべてなら制限なし", () => {
    expect(progressRangeStart("2026-12-05", "1m")).toBe("2026-11-05");
    expect(progressRangeStart("2026-12-05", "3m")).toBe("2026-09-05");
    expect(progressRangeStart("2026-12-05", "1y")).toBe("2025-12-05");
    expect(progressRangeStart("2026-12-05", "all")).toBeNull();
  });
});

describe("summarizeProgress（F-30）", () => {
  it("重量種目は、日ごとの最大重量・推定 1RM・総ボリュームを古い日から並べる", () => {
    const points = summarizeProgress("WEIGHT", [
      set("2026-11-08", { weightKg: 85, reps: 3 }),
      set("2026-11-01", { weightKg: 80, reps: 8 }),
      set("2026-11-08", { weightKg: 80, reps: 10 }),
    ]);
    expect(points).toEqual([
      expect.objectContaining({
        date: "2026-11-01",
        maxWeightKg: 80,
        estimated1rm: 101.33,
        volumeKg: 640,
        maxReps: null,
      }),
      expect.objectContaining({
        date: "2026-11-08",
        maxWeightKg: 85,
        estimated1rm: 106.67, // 80×10 のほうが大きい
        volumeKg: 1055,
      }),
    ]);
  });

  it("13 回以上のセットは推定 1RM に使わないが、最大重量とボリュームには数える", () => {
    const [point] = summarizeProgress("WEIGHT", [
      set("2026-11-01", { weightKg: 50, reps: 15 }),
    ]);
    expect(point).toMatchObject({
      maxWeightKg: 50,
      estimated1rm: null,
      volumeKg: 750,
    });
  });

  it("0.25kg 刻みのボリュームの小数の誤差を丸める", () => {
    const [point] = summarizeProgress("WEIGHT", [
      set("2026-11-01", { weightKg: 22.75, reps: 3 }),
      set("2026-11-01", { weightKg: 22.75, reps: 3 }),
      set("2026-11-01", { weightKg: 22.75, reps: 3 }),
    ]);
    expect(point.volumeKg).toBe(204.75);
  });

  it("自重は最大回数・合計回数、時間は最長時間・合計時間", () => {
    expect(
      summarizeProgress("BODYWEIGHT", [
        set("2026-11-01", { reps: 12 }),
        set("2026-11-01", { weightKg: 10, reps: 6 }),
      ]),
    ).toEqual([
      expect.objectContaining({
        maxReps: 12,
        totalReps: 18,
        maxWeightKg: null,
      }),
    ]);
    expect(
      summarizeProgress("TIMED", [
        set("2026-11-01", { durationSeconds: 60 }),
        set("2026-11-01", { durationSeconds: 90 }),
      ]),
    ).toEqual([
      expect.objectContaining({
        maxDurationSeconds: 90,
        totalDurationSeconds: 150,
      }),
    ]);
  });

  it("有酸素は距離と時間の合計", () => {
    expect(
      summarizeProgress("CARDIO", [
        set("2026-11-01", { distanceM: 3000, durationSeconds: 1200 }),
        set("2026-11-01", { distanceM: 2000, durationSeconds: 900 }),
      ]),
    ).toEqual([
      expect.objectContaining({ distanceM: 5000, totalDurationSeconds: 2100 }),
    ]);
  });

  it("数える値が 1 つもない日は点にしない", () => {
    expect(
      summarizeProgress("WEIGHT", [
        set("2026-11-01", { weightKg: 80, reps: 0 }),
        set("2026-11-02", { reps: 10 }),
      ]),
    ).toEqual([]);
  });
});
