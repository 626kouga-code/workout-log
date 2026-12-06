import { describe, expect, it } from "vitest";
import { postSchema } from "./post";

const ID1 = "01a21000-8800-7000-8000-000000000001";
const ID2 = "01a21000-8800-7000-8000-000000000002";
const id = (n: number) => `01a21000-8800-7000-8000-00000000000${n}`;

const parse = (input: Record<string, unknown>) => postSchema.safeParse(input);
const message = (input: Record<string, unknown>) => {
  const result = parse(input);
  return result.success ? null : result.error.issues[0].message;
};

describe("postSchema（F-50〜F-52）", () => {
  it("本文の前後の空白を除き、画像・ワークアウトは省略できる", () => {
    const result = parse({ body: "  今日はベンチ  " });
    expect(result.success && result.data).toEqual({
      body: "今日はベンチ",
      imageIds: [],
      workoutId: null,
    });
  });

  it("本文は 280 文字まで", () => {
    expect(parse({ body: "あ".repeat(280) }).success).toBe(true);
    expect(message({ body: "あ".repeat(281) })).toBe(
      "本文は 280 文字以内で入力してください",
    );
  });

  it("本文が空なら、画像かワークアウトが必要", () => {
    expect(message({ body: "   " })).toBe("本文を入力してください");
    expect(parse({ body: "", imageIds: [ID1] }).success).toBe(true);
    expect(parse({ body: "", workoutId: ID1 }).success).toBe(true);
  });

  it("画像は 4 枚まで・同じ画像は 1 回まで・ID の形であること", () => {
    expect(parse({ body: "x", imageIds: [1, 2, 3, 4].map(id) }).success).toBe(
      true,
    );
    expect(message({ body: "x", imageIds: [1, 2, 3, 4, 5].map(id) })).toBe(
      "画像は 4 枚までです",
    );
    expect(message({ body: "x", imageIds: [ID1, ID1] })).toBe(
      "同じ画像が 2 回指定されています",
    );
    expect(parse({ body: "x", imageIds: ["abc"] }).success).toBe(false);
    expect(parse({ body: "x", workoutId: "abc" }).success).toBe(false);
    expect(parse({ body: "x", imageIds: [ID2], workoutId: ID1 }).success).toBe(
      true,
    );
  });
});
