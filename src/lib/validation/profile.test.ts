import { describe, expect, it } from "vitest";
import { avatarUrl } from "@/lib/avatar";
import { avatarCropSchema, BIO_MAX_LENGTH, profileSchema } from "./profile";

describe("プロフィールの入力（F-71）", () => {
  it("前後の空白を除き、自己紹介は空でもよい", () => {
    expect(profileSchema.parse({ displayName: " たろう ", bio: "  " })).toEqual(
      { displayName: "たろう", bio: "" },
    );
  });

  it("表示名は 1〜50 文字、自己紹介は 160 文字まで", () => {
    expect(profileSchema.safeParse({ displayName: "", bio: "" }).success).toBe(
      false,
    );
    expect(
      profileSchema.safeParse({ displayName: "あ".repeat(51), bio: "" })
        .success,
    ).toBe(false);
    expect(
      profileSchema.safeParse({
        displayName: "a",
        bio: "あ".repeat(BIO_MAX_LENGTH),
      }).success,
    ).toBe(true);
    const tooLong = profileSchema.safeParse({
      displayName: "a",
      bio: "あ".repeat(BIO_MAX_LENGTH + 1),
    });
    expect(tooLong.error?.issues[0]?.message).toBe(
      "自己紹介は 160 文字以内で入力してください",
    );
  });

  it("切り抜く範囲は 0〜1 の割合（一辺は 0 より大きい）", () => {
    expect(avatarCropSchema.safeParse({ x: 0, y: 1, size: 1 }).success).toBe(
      true,
    );
    for (const bad of [
      { x: -0.1, y: 0, size: 1 },
      { x: 0, y: 0, size: 0 },
      { x: 0, y: 0, size: 1.1 },
      { x: "0", y: 0, size: 1 },
      { x: Number.NaN, y: 0, size: 1 },
    ]) {
      expect(avatarCropSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe("アイコンの URL", () => {
  it("キーの画像 ID を v に入れる（変えると URL も変わる）。アイコンが無ければ null", () => {
    expect(avatarUrl("u1", "avatars/u1/abc.webp")).toBe(
      "/api/avatars/u1?v=abc",
    );
    expect(avatarUrl("u1", null)).toBeNull();
  });
});
