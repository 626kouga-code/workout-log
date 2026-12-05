import { describe, expect, it } from "vitest";
import { jstToday } from "@/lib/date";
import {
  recentWeekStarts,
  summarizeWeeks,
  type SummaryWorkout,
} from "./weekly-summary";

// 2026-11-30 は月曜日
const DONE = "2026-11-30T01:00:00.000Z";

const workout = (
  performedOn: string,
  sets: Partial<SummaryWorkout["sets"][number]>[] = [{}],
): SummaryWorkout => ({
  performedOn,
  sets: sets.map((set) => ({
    bodyPart: "CHEST",
    weightKg: 80,
    reps: 10,
    completedAt: DONE,
    ...set,
  })),
});

describe("recentWeekStarts（日本時間の月曜始まり）", () => {
  it("今週を含む直近 n 週の月曜日を古い順に返す", () => {
    expect(recentWeekStarts("2026-12-02", 3)).toEqual([
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
    ]);
  });

  it("月曜日当日はその日から始まる週になる", () => {
    expect(recentWeekStarts("2026-11-30", 1)).toEqual(["2026-11-30"]);
  });

  it("日曜日は前の月曜日から始まる週になる", () => {
    expect(recentWeekStarts("2026-11-29", 1)).toEqual(["2026-11-23"]);
  });

  it("日本時間の日曜 23:59 はまだ前の週、月曜 0:00 から次の週（UTC ではどちらも日曜）", () => {
    const sundayNight = new Date("2026-11-29T14:59:59.999Z");
    const mondayMidnight = new Date("2026-11-29T15:00:00.000Z");
    expect(recentWeekStarts(jstToday(sundayNight), 1)).toEqual(["2026-11-23"]);
    expect(recentWeekStarts(jstToday(mondayMidnight), 1)).toEqual([
      "2026-11-30",
    ]);
  });

  it("月や年をまたいでも 7 日ずつさかのぼる", () => {
    expect(recentWeekStarts("2027-01-06", 3)).toEqual([
      "2026-12-21",
      "2026-12-28",
      "2027-01-04",
    ]);
  });
});

describe("summarizeWeeks（F-34）", () => {
  const weeks = ["2026-11-16", "2026-11-23", "2026-11-30"];

  it("週ごとの日数と総ボリュームを数え、記録のない週は 0 にする", () => {
    const summary = summarizeWeeks(
      [
        workout("2026-11-23"),
        workout("2026-11-29"), // 日曜日なので 11/23 の週
        workout("2026-11-30", [{ weightKg: 60, reps: 5 }]),
      ],
      weeks,
    );
    expect(summary.weeks).toEqual([
      { weekStart: "2026-11-16", trainingDays: 0, volumeKg: 0 },
      { weekStart: "2026-11-23", trainingDays: 2, volumeKg: 1600 },
      { weekStart: "2026-11-30", trainingDays: 1, volumeKg: 300 },
    ]);
  });

  it("同じ日の 2 回のワークアウトは 1 日と数え、ボリュームは合計する", () => {
    const summary = summarizeWeeks(
      [workout("2026-11-24"), workout("2026-11-24")],
      weeks,
    );
    expect(summary.weeks[1]).toEqual({
      weekStart: "2026-11-23",
      trainingDays: 1,
      volumeKg: 1600,
    });
  });

  it("未完了のセットはボリュームにも部位にも数えない", () => {
    const summary = summarizeWeeks(
      [workout("2026-11-24", [{}, { completedAt: null, bodyPart: "BACK" }])],
      weeks,
    );
    expect(summary.weeks[1].volumeKg).toBe(800);
    expect(summary.bodyParts).toEqual([
      { bodyPart: "CHEST", setCount: 1, ratio: 1 },
    ]);
  });

  it("範囲より前・後のワークアウトは数えない", () => {
    const summary = summarizeWeeks(
      [workout("2026-11-15"), workout("2026-12-07")],
      weeks,
    );
    expect(summary.weeks.every((w) => w.trainingDays === 0)).toBe(true);
    expect(summary.bodyParts).toEqual([]);
  });

  it("部位別の割合は完了したセット数で数え、重量のない種目も含め、部位の表示順に並べる", () => {
    const summary = summarizeWeeks(
      [
        workout("2026-11-24", [
          { bodyPart: "LEGS" },
          { bodyPart: "CHEST" },
          { bodyPart: "ABS", weightKg: null, reps: 20 },
          { bodyPart: "CHEST" },
        ]),
      ],
      weeks,
    );
    expect(summary.bodyParts).toEqual([
      { bodyPart: "CHEST", setCount: 2, ratio: 0.5 },
      { bodyPart: "LEGS", setCount: 1, ratio: 0.25 },
      { bodyPart: "ABS", setCount: 1, ratio: 0.25 },
    ]);
  });
});
