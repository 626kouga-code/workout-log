import { describe, expect, it } from "vitest";
import { parseProgressRange, progressRangeStart } from "./progress-range";

describe("グラフの期間（F-30, F-41）", () => {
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
