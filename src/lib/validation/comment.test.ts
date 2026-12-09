import { describe, expect, it } from "vitest";
import { commentSchema } from "./comment";

const POST = "01a21000-8800-7000-8000-000000000001";
const PARENT = "01a21000-8800-7000-8000-000000000002";

const message = (input: Record<string, unknown>) => {
  const result = commentSchema.safeParse({ postId: POST, ...input });
  return result.success ? null : result.error.issues[0].message;
};

describe("commentSchema（F-61・F-62）", () => {
  it("前後の空白を除き、返信先は省略できる", () => {
    expect(commentSchema.parse({ postId: POST, body: "  ナイス  " })).toEqual({
      postId: POST,
      body: "ナイス",
      parentId: null,
    });
    expect(
      commentSchema.parse({ postId: POST, body: "返信", parentId: PARENT })
        .parentId,
    ).toBe(PARENT);
  });

  it("本文は 1〜280 文字", () => {
    expect(message({ body: "   " })).toBe("コメントを入力してください");
    expect(message({ body: "あ".repeat(280) })).toBeNull();
    expect(message({ body: "あ".repeat(281) })).toBe(
      "コメントは 280 文字以内で入力してください",
    );
  });

  it("投稿・返信先は ID の形であること", () => {
    expect(message({ postId: "abc", body: "x" })).not.toBeNull();
    expect(message({ body: "x", parentId: "abc" })).not.toBeNull();
  });
});
