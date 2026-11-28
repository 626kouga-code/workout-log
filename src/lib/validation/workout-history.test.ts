import { describe, expect, it } from "vitest";
import { historyFilterSchema, parseMonth } from "./workout-history";

const ID = "01a21000-8800-7000-8000-000000000000";

describe("historyFilterSchema", () => {
  it("指定がなければ絞り込まない（空文字も指定なし）", () => {
    expect(historyFilterSchema.parse({})).toEqual({});
    expect(historyFilterSchema.parse({ exerciseId: "", bodyPart: "" })).toEqual(
      {},
    );
  });

  it("種目 ID と部位を受け取る", () => {
    expect(
      historyFilterSchema.parse({ exerciseId: ID, bodyPart: "CHEST" }),
    ).toEqual({ exerciseId: ID, bodyPart: "CHEST" });
  });

  it.each([
    ["ID の形でない種目", { exerciseId: "abc" }],
    ["存在しない部位", { bodyPart: "NECK" }],
  ])("%s は不正", (_, input) => {
    expect(historyFilterSchema.safeParse(input).success).toBe(false);
  });
});

describe("parseMonth", () => {
  it("YYYY-MM を受け取る", () => {
    expect(parseMonth("2026-11")).toBe("2026-11");
  });

  it.each([undefined, "", "2026-13", "2026-1", "26-11", ["2026-11"]])(
    "不正な値（%s）は null",
    (value) => {
      expect(parseMonth(value)).toBeNull();
    },
  );
});
