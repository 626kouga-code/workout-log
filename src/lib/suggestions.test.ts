import { describe, expect, it } from "vitest";
import { jstToday } from "@/lib/date";
import {
  recentWindowStart,
  recommendRoutine,
  suggestNextWeight,
  targetRepsFor,
  untrainedBodyParts,
  type PreviousSet,
} from "./suggestions";

describe("記録の偏り（F-35：過去 7 日間・主要 5 部位）", () => {
  it("過去 7 日間は、今日を含めて 6 日前から", () => {
    expect(recentWindowStart("2026-12-06")).toBe("2026-11-30");
    expect(recentWindowStart("2027-01-03")).toBe("2026-12-28");
  });

  it("日本時間の 0 時の前後で「今日」が変わり、7 日間もずれる（UTC ではどちらも同じ日）", () => {
    const beforeMidnight = new Date("2026-12-06T14:59:59.999Z"); // 12/6 23:59 JST
    const afterMidnight = new Date("2026-12-06T15:00:00.000Z"); // 12/7 0:00 JST
    expect(recentWindowStart(jstToday(beforeMidnight))).toBe("2026-11-30");
    expect(recentWindowStart(jstToday(afterMidnight))).toBe("2026-12-01");
  });

  it("主要 5 部位のうち、やっていない部位を表示順で返す（腹・全身・有酸素は知らせない）", () => {
    expect(untrainedBodyParts(["CHEST", "ABS", "CARDIO"])).toEqual([
      "BACK",
      "LEGS",
      "SHOULDERS",
      "ARMS",
    ]);
    expect(
      untrainedBodyParts(["CHEST", "BACK", "LEGS", "SHOULDERS", "ARMS"]),
    ).toEqual([]);
  });

  it("記録がなければ、主要 5 部位すべて", () => {
    expect(untrainedBodyParts([])).toHaveLength(5);
  });
});

const set = (
  weightKg: number | null,
  reps: number | null,
  completed = true,
): PreviousSet => ({ weightKg, reps, completed });

describe("次の目標重量（F-36）", () => {
  it("メニューの目標回数があり、いちばん重い重量のセットをすべて目標回数以上こなせていれば +2.5kg", () => {
    const sets = [set(40, 12), set(60, 10), set(60, 10), set(60, 11)];
    expect(suggestNextWeight("WEIGHT", sets, 10)).toEqual({
      weightKg: 62.5,
      increased: true,
    });
  });

  it("目標回数に届かないセットがあれば、同じ重量", () => {
    const sets = [set(60, 10), set(60, 8)];
    expect(suggestNextWeight("WEIGHT", sets, 10)).toEqual({
      weightKg: 60,
      increased: false,
    });
  });

  it("目標回数をこなしていても、未完了のセットがあれば同じ重量", () => {
    const sets = [set(60, 10), set(60, 10, false)];
    expect(suggestNextWeight("WEIGHT", sets, 10)?.increased).toBe(false);
  });

  it("目標回数がなければ、前回のセットがすべて完了していれば +2.5kg", () => {
    expect(suggestNextWeight("WEIGHT", [set(50, 8), set(60, 5)], null)).toEqual(
      { weightKg: 62.5, increased: true },
    );
    expect(
      suggestNextWeight("WEIGHT", [set(50, 8), set(60, 5, false)], null),
    ).toEqual({ weightKg: 60, increased: false });
  });

  it("完了したかが分からない古いデータは、未完了と同じに扱う", () => {
    expect(
      suggestNextWeight("WEIGHT", [{ weightKg: 60, reps: 10 }], null)
        ?.increased,
    ).toBe(false);
  });

  it("重量種目以外・前回の記録に重量がなければ提案しない", () => {
    expect(suggestNextWeight("BODYWEIGHT", [set(10, 10)], null)).toBeNull();
    expect(suggestNextWeight("WEIGHT", [set(null, 10)], null)).toBeNull();
    expect(suggestNextWeight("WEIGHT", [], null)).toBeNull();
  });

  it("目標回数は、その種目を含むメニューのうち、いちばん少ない回数", () => {
    const routines = [
      { items: [{ exercise: { id: "bench" }, targetReps: 10 }] },
      {
        items: [
          { exercise: { id: "bench" }, targetReps: 8 },
          { exercise: { id: "squat" }, targetReps: 5 },
        ],
      },
    ];
    expect(targetRepsFor("bench", routines)).toBe(8);
    expect(targetRepsFor("squat", routines)).toBe(5);
    expect(targetRepsFor("deadlift", routines)).toBeNull();
  });
});

describe("メニューの提案（F-37）", () => {
  const routine = (id: string, parts: ("CHEST" | "LEGS" | "BACK")[]) => ({
    id,
    items: parts.map((bodyPart) => ({ exercise: { bodyPart } })),
  });

  it("やっていない部位をいちばん多く含むメニューを選ぶ", () => {
    const result = recommendRoutine(
      [routine("chest", ["CHEST"]), routine("lower", ["LEGS", "BACK"])],
      ["LEGS", "BACK", "SHOULDERS"],
    );
    expect(result).toEqual({ routineId: "lower", bodyParts: ["LEGS", "BACK"] });
  });

  it("同じ数なら、渡した順で先のもの", () => {
    const result = recommendRoutine(
      [routine("a", ["LEGS"]), routine("b", ["LEGS"])],
      ["LEGS"],
    );
    expect(result?.routineId).toBe("a");
  });

  it("やっていない部位を含むメニューがない・部位がなければ null", () => {
    expect(
      recommendRoutine([routine("chest", ["CHEST"])], ["LEGS"]),
    ).toBeNull();
    expect(recommendRoutine([routine("chest", ["CHEST"])], [])).toBeNull();
  });
});
