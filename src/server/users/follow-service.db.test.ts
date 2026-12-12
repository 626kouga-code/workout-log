import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import {
  decodeFollowCursor,
  follow,
  listFollowers,
  listFollowing,
  unfollow,
} from "./follow-service";

// MySQL を使う結合テスト（F-72・F-73）

type Actor = { id: string; emailVerified: boolean };

async function createUser(handle: string, verified = true): Promise<Actor> {
  const id = newId();
  await db.user.create({
    data: {
      id,
      email: `${handle}@example.com`,
      passwordHash: "x",
      handle,
      displayName: `${handle}さん`,
      emailVerifiedAt: verified ? new Date() : null,
    },
  });
  return { id, emailVerified: verified };
}

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

const countFollows = () => db.follow.count();

describe("フォロー・解除（F-72）", () => {
  it("フォローするとフォロワー数が増え、解除すると減る", async () => {
    const taro = await createUser("taro");
    await createUser("hanako");

    expect(await follow(taro, "hanako")).toEqual({
      following: true,
      followerCount: 1,
    });
    expect(await unfollow(taro, "hanako")).toEqual({
      following: false,
      followerCount: 0,
    });
  });

  it("自分自身はフォローできない（VALIDATION_ERROR）", async () => {
    const taro = await createUser("taro");
    await expectAppError(follow(taro, "taro"), "VALIDATION_ERROR");
    expect(await countFollows()).toBe(0);
  });

  it("メールアドレスが未確認なら 403（EMAIL_NOT_VERIFIED）で、フォローも解除もできない", async () => {
    const unverified = await createUser("unverified", false);
    await createUser("hanako");
    await expectAppError(follow(unverified, "hanako"), "EMAIL_NOT_VERIFIED");
    await expectAppError(unfollow(unverified, "hanako"), "EMAIL_NOT_VERIFIED");
    expect(await countFollows()).toBe(0);
  });

  it("いないユーザーは NOT_FOUND", async () => {
    const taro = await createUser("taro");
    await expectAppError(follow(taro, "nobody"), "NOT_FOUND");
  });

  it("ユーザーIDの大文字小文字は区別しない", async () => {
    const taro = await createUser("taro");
    await createUser("hanako");
    expect((await follow(taro, "HANAKO")).followerCount).toBe(1);
  });

  it("冪等：2 回フォローしても・同時に押しても 1 件、フォローしていなくても解除は成功", async () => {
    const taro = await createUser("taro");
    await createUser("hanako");

    await follow(taro, "hanako");
    await follow(taro, "hanako");
    await Promise.all([follow(taro, "hanako"), follow(taro, "hanako")]);
    expect(await countFollows()).toBe(1);

    await unfollow(taro, "hanako");
    expect(await unfollow(taro, "hanako")).toEqual({
      following: false,
      followerCount: 0,
    });
  });
});

describe("フォロー・フォロワー一覧（F-73）", () => {
  it("新しくフォローした順に並び、カーソルで続きを重複・欠落なく取れる（同じ時刻のフォローがあっても）", async () => {
    const star = await createUser("star");
    const fans: Actor[] = [];
    for (let i = 0; i < 5; i++) fans.push(await createUser(`fan${i}`));
    // 3 人は同じ時刻、2 人はそれより後にフォローした
    const base = new Date("2026-12-01T00:00:00.000Z");
    await db.follow.createMany({
      data: fans.map((fan, i) => ({
        followerId: fan.id,
        followeeId: star.id,
        createdAt: new Date(base.getTime() + Math.max(0, i - 2) * 1000),
      })),
    });

    const seen: string[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 5; i++) {
      const page = await listFollowers("star", cursor, 2);
      expect(page).not.toBeNull();
      seen.push(...page!.items.map((user) => user.handle));
      cursor = page!.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    // 最後にフォローした fan4 が先頭
    expect(seen.slice(0, 2)).toEqual(["fan4", "fan3"]);
  });

  it("フォロー中の一覧には、その人がフォローしている人が出る（表示名・自己紹介つき）", async () => {
    const taro = await createUser("taro");
    await createUser("hanako");
    await db.user.update({
      where: { handle: "hanako" },
      data: { bio: "ベンチプレス 100kg が目標" },
    });
    await follow(taro, "hanako");

    const following = await listFollowing("taro", null);
    expect(following?.items).toEqual([
      expect.objectContaining({
        handle: "hanako",
        displayName: "hanakoさん",
        bio: "ベンチプレス 100kg が目標",
        avatarUrl: null,
      }),
    ]);
    expect(following?.nextCursor).toBeNull();
    expect((await listFollowers("taro", null))?.items).toEqual([]);
  });

  it("いないユーザーなら null。形式が正しくないカーソルは最初のページとして扱う", async () => {
    expect(await listFollowing("nobody", null)).toBeNull();
    expect(decodeFollowCursor("abc")).toBeNull();
    expect(decodeFollowCursor("123.not-an-id")).toBeNull();

    const taro = await createUser("taro");
    await createUser("hanako");
    await follow(taro, "hanako");
    expect((await listFollowing("taro", "broken"))?.items).toHaveLength(1);
  });
});
