import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { getObjectBytes } from "@/server/storage/s3";
import { follow } from "./follow-service";
import {
  getAvatarSignedUrl,
  getProfile,
  getProfileStats,
  updateProfile,
  uploadAvatar,
} from "./profile-service";

// MySQL と S3Mock（docker compose up -d）を使う結合テスト（F-70・F-71）

async function createUser(handle: string) {
  const id = newId();
  await db.user.create({
    data: {
      id,
      email: `${handle}@example.com`,
      passwordHash: "x",
      handle,
      displayName: `${handle}さん`,
      emailVerifiedAt: new Date(),
    },
  });
  return { id, emailVerified: true };
}

async function createWorkout(
  userId: string,
  performedOn: string,
  finished = true,
) {
  const startedAt = new Date(`${performedOn}T01:00:00.000Z`);
  await db.workout.create({
    data: {
      id: newId(),
      userId,
      performedOn: new Date(`${performedOn}T00:00:00.000Z`),
      startedAt,
      finishedAt: finished ? new Date(startedAt.getTime() + 3600_000) : null,
      clientUpdatedAt: startedAt,
    },
  });
}

const image = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: "#3366cc" },
  })
    .png()
    .toBuffer();

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe("プロフィール（F-70）", () => {
  it("フォロー数・フォロワー数と、見ている人がフォローしているかを返す", async () => {
    const taro = await createUser("taro");
    const hanako = await createUser("hanako");
    await follow(taro, "hanako");

    expect(await getProfile("hanako", taro.id)).toEqual(
      expect.objectContaining({
        id: hanako.id,
        handle: "hanako",
        displayName: "hanakoさん",
        bio: "",
        avatarUrl: null,
        followingCount: 0,
        followerCount: 1,
        isMe: false,
        isFollowing: true,
      }),
    );
    expect(await getProfile("taro", taro.id)).toEqual(
      expect.objectContaining({
        followingCount: 1,
        isMe: true,
        isFollowing: false,
      }),
    );
    // 未ログイン
    expect((await getProfile("hanako", null))?.isFollowing).toBe(false);
    expect(await getProfile("nobody", null)).toBeNull();
  });

  it("実績：終了済みのワークアウトをした日の数（同じ日は 1 日）と、今月（日本時間）の日数", async () => {
    const { id } = await createUser("taro");
    await createWorkout(id, "2026-11-30");
    await createWorkout(id, "2026-12-01");
    await createWorkout(id, "2026-12-01");
    await createWorkout(id, "2026-12-10");
    // 記録中は数えない
    await createWorkout(id, "2026-12-11", false);
    // 他人の分も数えない
    const other = await createUser("hanako");
    await createWorkout(other.id, "2026-12-05");

    // 日本時間では 2026-12-12（UTC では 12-11 の 15 時過ぎ）
    const now = new Date("2026-12-11T16:00:00.000Z");
    expect(await getProfileStats(id, now)).toEqual({
      totalDays: 3,
      monthDays: 2,
    });
    // 日本時間の 12 月 1 日 0 時より前は、まだ 11 月
    expect(
      await getProfileStats(id, new Date("2026-11-30T14:59:00.000Z")),
    ).toEqual({ totalDays: 3, monthDays: 1 });
  });

  it("記録が無ければ 0 日", async () => {
    const { id } = await createUser("taro");
    expect(await getProfileStats(id)).toEqual({ totalDays: 0, monthDays: 0 });
  });
});

describe("プロフィール編集（F-71）", () => {
  it("表示名・自己紹介を変えられる", async () => {
    const { id } = await createUser("taro");
    await updateProfile(id, { displayName: "たろう", bio: "毎朝走ります" });
    expect(await getProfile("taro", null)).toEqual(
      expect.objectContaining({ displayName: "たろう", bio: "毎朝走ります" }),
    );
  });

  it("アイコンは選んだ範囲を 400×400 に切り抜いて保存し、変え直すと古いファイルを消す", async () => {
    const { id } = await createUser("taro");
    const firstUrl = await uploadAvatar(id, await image(1200, 800), {
      x: 0.25,
      y: 0,
      size: 1,
    });
    expect(firstUrl).toMatch(new RegExp(`^/api/avatars/${id}\\?v=`));
    const first = (await db.user.findUniqueOrThrow({ where: { id } }))
      .avatarKey!;
    expect(first).toMatch(new RegExp(`^avatars/${id}/.+\\.webp$`));

    const saved = await sharp(await getObjectBytes(first)).metadata();
    expect(saved).toEqual(
      expect.objectContaining({ format: "webp", width: 400, height: 400 }),
    );
    expect((await getProfile("taro", null))?.avatarUrl).toBe(firstUrl);
    await expect(getAvatarSignedUrl(id)).resolves.toContain(first);

    const secondUrl = await uploadAvatar(id, await image(500, 500), {
      x: 0,
      y: 0,
      size: 0.5,
    });
    expect(secondUrl).not.toBe(firstUrl);
    await expect(getObjectBytes(first)).rejects.toThrow();
  });

  it("画像でないファイルは VALIDATION_ERROR で、アイコンは変わらない", async () => {
    const { id } = await createUser("taro");
    await expectAppError(
      uploadAvatar(id, Buffer.from("not an image"), { x: 0, y: 0, size: 1 }),
      "VALIDATION_ERROR",
    );
    expect(
      (await db.user.findUniqueOrThrow({ where: { id } })).avatarKey,
    ).toBeNull();
    await expectAppError(getAvatarSignedUrl(id), "NOT_FOUND");
  });
});
