import { describe, expect, it } from "vitest";
import { movingAverages, targetDiffKg } from "./body-weight";

const rec = (measuredOn: string, weightKg: number) => ({
  measuredOn,
  weightKg,
});

describe("movingAverages（F-41：日付で 7 日間）", () => {
  it("その日を含む過去 7 日（6 日前〜当日）の記録を平均する", () => {
    const averages = movingAverages([
      rec("2026-11-01", 60),
      rec("2026-11-02", 61),
      rec("2026-11-07", 62), // 11/1〜11/7 の 3 件
      rec("2026-11-08", 64), // 11/2〜11/8 の 3 件（11/1 は外れる）
    ]);
    expect(averages.get("2026-11-01")).toBe(60);
    expect(averages.get("2026-11-02")).toBe(60.5);
    expect(averages.get("2026-11-07")).toBe(61);
    expect(averages.get("2026-11-08")).toBe(62.3); // 187 ÷ 3 = 62.333…
  });

  it("記録のない日は数えない（間が空けば、その日の記録だけの平均）", () => {
    const averages = movingAverages([
      rec("2026-11-01", 60),
      rec("2026-11-20", 58),
    ]);
    expect(averages.get("2026-11-20")).toBe(58);
  });

  it("並び順に関係なく、月をまたいでも日付で数える", () => {
    const averages = movingAverages([
      rec("2026-12-02", 62),
      rec("2026-11-26", 60), // 12/2 の 6 日前なので含む
      rec("2026-11-25", 50), // 7 日前なので含まない
    ]);
    expect(averages.get("2026-12-02")).toBe(61);
    expect(averages.get("2026-11-26")).toBe(55);
  });

  it("記録がなければ空", () => {
    expect(movingAverages([]).size).toBe(0);
  });
});

describe("targetDiffKg（F-42）", () => {
  it("最新の体重 − 目標を 0.1kg に丸める", () => {
    expect(targetDiffKg(62.3, 60)).toBe(2.3);
    expect(targetDiffKg(58.1, 60)).toBe(-1.9);
    expect(targetDiffKg(60, 60)).toBe(0);
  });

  it("どちらかがなければ null", () => {
    expect(targetDiffKg(null, 60)).toBeNull();
    expect(targetDiffKg(60, null)).toBeNull();
  });
});
