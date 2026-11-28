import { describe, expect, it } from "vitest";
import {
  buildMonthGrid,
  monthLabel,
  monthOf,
  monthRange,
  shiftMonth,
  weekdayOf,
} from "./calendar";

describe("buildMonthGrid", () => {
  it("月曜始まりで、前後の月の日で 7 日ずつに埋める（2026年11月は日曜始まり）", () => {
    const weeks = buildMonthGrid("2026-11");
    // 11/1 は日曜なので、最初の週は 10/26（月）〜11/1（日）
    expect(weeks[0].map((d) => d.date)).toEqual([
      "2026-10-26",
      "2026-10-27",
      "2026-10-28",
      "2026-10-29",
      "2026-10-30",
      "2026-10-31",
      "2026-11-01",
    ]);
    expect(weeks[0][6]).toEqual({ date: "2026-11-01", day: 1, inMonth: true });
    expect(weeks[0][0].inMonth).toBe(false);
    // 11/30 は月曜なので、最後の週は 11/30〜12/6
    const last = weeks[weeks.length - 1];
    expect(last[0].date).toBe("2026-11-30");
    expect(last[6]).toEqual({ date: "2026-12-06", day: 6, inMonth: false });
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it("月曜から始まり日曜で終わる月は埋め草がない（2027年2月）", () => {
    const weeks = buildMonthGrid("2027-02");
    expect(weeks).toHaveLength(4);
    expect(weeks.flat().every((d) => d.inMonth)).toBe(true);
  });

  it("うるう年の 2 月は 29 日まで", () => {
    const days = buildMonthGrid("2028-02")
      .flat()
      .filter((d) => d.inMonth);
    expect(days).toHaveLength(29);
  });
});

describe("月の計算", () => {
  it("shiftMonth は年をまたぐ", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-11", 0)).toBe("2026-11");
  });

  it("monthRange は月の初日と末日", () => {
    expect(monthRange("2026-11")).toEqual({
      first: "2026-11-01",
      last: "2026-11-30",
    });
    expect(monthRange("2026-12").last).toBe("2026-12-31");
  });

  it("monthOf・monthLabel・weekdayOf", () => {
    expect(monthOf("2026-11-29")).toBe("2026-11");
    expect(monthLabel("2026-01")).toBe("2026年1月");
    expect(weekdayOf("2026-11-29")).toBe("日");
    expect(weekdayOf("2026-11-30")).toBe("月");
  });
});
