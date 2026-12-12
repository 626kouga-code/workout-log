import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { signUpSchema } from "@/lib/validation/auth";
import { signUp } from "@/server/auth/auth-service";
import { createSessionRecord } from "@/server/auth/session-store";
import { db } from "@/server/db";
import { createComment, likePost } from "@/server/posts/reaction-service";
import { deleteObjects, getObjectBytes, putObject } from "@/server/storage/s3";
import { purgeStorageDeletions } from "@/server/storage/storage-deletions";
import { deleteAccount, WRONG_PASSWORD } from "./account-service";
import { follow } from "./follow-service";

// MySQL と S3Mock（docker compose up -d）を使う結合テスト（退会 F-06、docs/08）

// S3 の削除の失敗を作れるよう、deleteObjects だけ差し替えられるようにする（ふだんは本物を呼ぶ）
vi.mock("@/server/storage/s3", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/storage/s3")>();
  return { ...actual, deleteObjects: vi.fn(actual.deleteObjects) };
});

const PASSWORD = "password123";

async function createUser(handle: string) {
  const { userId } = await signUp(
    signUpSchema.parse({
      email: `${handle}@example.com`,
      password: PASSWORD,
      handle,
      displayName: `${handle}さん`,
      agreeToTerms: true,
    }),
  );
  await db.user.update({
    where: { id: userId },
    data: { emailVerifiedAt: new Date() },
  });
  return { id: userId, handle, emailVerified: true };
}

type Actor = Awaited<ReturnType<typeof createUser>>;

async function createPost(user: Actor, body = "投稿") {
  const id = newId();
  await db.post.create({ data: { id, userId: user.id, body } });
  return id;
}

/** S3 に置いた投稿画像（投稿済み）。キーを返す */
async function createPostImage(user: Actor, postId: string | null) {
  const id = newId();
  const keys = {
    originalKey: `post-images/${user.id}/${id}/display.webp`,
    thumbnailKey: `post-images/${user.id}/${id}/thumb.webp`,
  };
  await Promise.all([
    putObject(keys.originalKey, Buffer.from("display"), "image/webp"),
    putObject(keys.thumbnailKey, Buffer.from("thumb"), "image/webp"),
  ]);
  await db.postImage.create({
    data: { id, userId: user.id, postId, width: 10, height: 10, ...keys },
  });
  return [keys.originalKey, keys.thumbnailKey];
}

/** 自分の種目を使った、終了済みのワークアウトとメニュー・体重 */
async function createRecords(user: Actor) {
  const exerciseId = newId();
  await db.exercise.create({
    data: {
      id: exerciseId,
      userId: user.id,
      name: "マイ種目",
      bodyPart: "CHEST",
      kind: "WEIGHT",
    },
  });
  const now = new Date();
  const workoutId = newId();
  await db.workout.create({
    data: {
      id: workoutId,
      userId: user.id,
      performedOn: new Date("2026-12-01T00:00:00.000Z"),
      startedAt: now,
      finishedAt: now,
      clientUpdatedAt: now,
      exercises: {
        create: {
          id: newId(),
          exerciseId,
          sortOrder: 0,
          clientUpdatedAt: now,
          sets: {
            create: {
              id: newId(),
              sortOrder: 0,
              weightKg: 60,
              reps: 10,
              completedAt: now,
              clientUpdatedAt: now,
            },
          },
        },
      },
    },
  });
  await db.routine.create({
    data: {
      id: newId(),
      userId: user.id,
      name: "メニュー",
      items: {
        create: { id: newId(), exerciseId, sortOrder: 0, targetSets: 3 },
      },
    },
  });
  await db.bodyWeight.create({
    data: {
      id: newId(),
      userId: user.id,
      measuredOn: new Date("2026-12-01T00:00:00.000Z"),
      weightKg: 70,
    },
  });
}

async function countOwned(userId: string) {
  const [
    users,
    sessions,
    exercises,
    workouts,
    routines,
    bodyWeights,
    posts,
    images,
    likes,
    comments,
    follows,
    notifications,
  ] = await Promise.all([
    db.user.count({ where: { id: userId } }),
    db.session.count({ where: { userId } }),
    db.exercise.count({ where: { userId } }),
    db.workout.count({ where: { userId } }),
    db.routine.count({ where: { userId } }),
    db.bodyWeight.count({ where: { userId } }),
    db.post.count({ where: { userId } }),
    db.postImage.count({ where: { userId } }),
    db.like.count({ where: { userId } }),
    db.comment.count({ where: { userId } }),
    db.follow.count({
      where: { OR: [{ followerId: userId }, { followeeId: userId }] },
    }),
    db.notification.count({
      where: { OR: [{ recipientId: userId }, { actorId: userId }] },
    }),
  ]);
  return {
    users,
    sessions,
    exercises,
    workouts,
    routines,
    bodyWeights,
    posts,
    images,
    likes,
    comments,
    follows,
    notifications,
  };
}

const comment = (user: Actor, postId: string, parentId?: string) =>
  createComment(user, {
    postId,
    body: `${user.handle}のコメント`,
    parentId: parentId ?? null,
  });

async function expectS3Missing(key: string) {
  await expect(getObjectBytes(key)).rejects.toThrow();
}

describe("deleteAccount", () => {
  it("本人のデータをすべて消し、他人のデータは残す。S3 の画像も消える", async () => {
    const me = await createUser("leaver");
    const other = await createUser("stayer");
    await createSessionRecord(me.id);
    await createRecords(me);
    await createRecords(other);

    const myPost = await createPost(me);
    const myKeys = [
      ...(await createPostImage(me, myPost)),
      // 投稿前の画像
      ...(await createPostImage(me, null)),
    ];
    const avatarKey = `avatars/${me.id}/${newId()}.webp`;
    await putObject(avatarKey, Buffer.from("avatar"), "image/webp");
    await db.user.update({ where: { id: me.id }, data: { avatarKey } });

    const otherPost = await createPost(other);
    const otherKeys = await createPostImage(other, otherPost);
    // 相互にフォロー・いいね・コメント（通知も両方向にできる）
    await follow(me, other.handle);
    await follow(other, me.handle);
    await likePost(me, otherPost);
    await likePost(other, myPost);
    await comment(me, otherPost);
    await comment(other, myPost);
    // 他人のコメントは本人の投稿と一緒に消え、他人の投稿への他人のコメントは残る
    const othersOwnComment = await comment(other, otherPost);

    await deleteAccount(me.id, PASSWORD);

    expect(await countOwned(me.id)).toEqual({
      users: 0,
      sessions: 0,
      exercises: 0,
      workouts: 0,
      routines: 0,
      bodyWeights: 0,
      posts: 0,
      images: 0,
      likes: 0,
      comments: 0,
      follows: 0,
      notifications: 0,
    });
    // 他人のデータは残る（本人の投稿に付けたいいね・コメントは、投稿と一緒に消える）
    expect(await countOwned(other.id)).toMatchObject({
      users: 1,
      exercises: 1,
      workouts: 1,
      routines: 1,
      bodyWeights: 1,
      posts: 1,
      images: 1,
      likes: 0,
      comments: 1,
      follows: 0,
      notifications: 0,
    });
    expect(
      await db.comment.findUnique({ where: { id: othersOwnComment } }),
    ).not.toBeNull();
    expect(
      await db.exercise.count({ where: { userId: null } }),
    ).toBeGreaterThan(0);

    for (const key of [...myKeys, avatarKey]) await expectS3Missing(key);
    for (const key of otherKeys) {
      await expect(getObjectBytes(key)).resolves.toBeInstanceOf(Buffer);
    }
    expect(await db.storageDeletion.count()).toBe(0);
  });

  it("ほかの人の返信が付いたコメントは、本文を消して書き手のない「削除されたユーザー」として残す", async () => {
    const me = await createUser("leaver");
    const other = await createUser("stayer");
    const post = await createPost(other);

    // ほかの人の返信が付いた、本人のコメント → 残る
    const kept = await comment(me, post);
    const othersReply = await comment(other, post, kept);
    // 本人の返信しか付いていない、本人のコメント → 消える
    const onlyMine = await comment(me, post);
    await comment(me, post, onlyMine);
    // 返信のない本人のコメント → 消える
    const lonely = await comment(me, post);
    // 他人のコメントへの本人の返信 → 消え、他人のコメントは残る
    const othersComment = await comment(other, post);
    const myReply = await comment(me, post, othersComment);

    await deleteAccount(me.id, PASSWORD);

    expect(await db.comment.findUnique({ where: { id: kept } })).toMatchObject({
      userId: null,
      body: "",
      deletedAt: expect.any(Date),
    });
    expect(
      await db.comment.findUnique({ where: { id: othersReply } }),
    ).toMatchObject({ userId: other.id, parentId: kept });
    // 残したコメントへの通知（返信の通知は別の人あて）も残らない
    expect(await db.notification.count({ where: { commentId: kept } })).toBe(0);
    for (const id of [onlyMine, lonely, myReply]) {
      expect(await db.comment.findUnique({ where: { id } })).toBeNull();
    }
    expect(
      await db.comment.findUnique({ where: { id: othersComment } }),
    ).not.toBeNull();
  });

  it("本人の返信がなくなって空になった、論理削除済みの親コメントは消す", async () => {
    const me = await createUser("leaver");
    const other = await createUser("stayer");
    const post = await createPost(other);
    const parent = await comment(other, post);
    await comment(me, post, parent);
    // 親は返信が付いたまま本人（other）が消したので、論理削除になっている
    await db.comment.update({
      where: { id: parent },
      data: { deletedAt: new Date(), body: "" },
    });

    await deleteAccount(me.id, PASSWORD);

    expect(await db.comment.count({ where: { postId: post } })).toBe(0);
  });

  it("パスワードが違えば、何も消さない", async () => {
    const me = await createUser("leaver");
    await createRecords(me);
    const error = await deleteAccount(me.id, "wrong-password").catch((e) => e);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: "VALIDATION_ERROR",
      fieldErrors: { password: [WRONG_PASSWORD] },
    });
    expect(await countOwned(me.id)).toMatchObject({ users: 1, workouts: 1 });
  });

  it("退会したあと、同じメールアドレス・ユーザーIDで登録し直せる", async () => {
    const me = await createUser("leaver");
    await deleteAccount(me.id, PASSWORD);
    const again = await createUser("leaver");
    expect(again.id).not.toBe(me.id);
  });

  it("S3 の削除に失敗しても退会は成功し、控えが残って、あとで消し直せる", async () => {
    const me = await createUser("leaver");
    const post = await createPost(me);
    const keys = await createPostImage(me, post);
    vi.mocked(deleteObjects).mockRejectedValueOnce(
      new Error("S3 が落ちている"),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await deleteAccount(me.id, PASSWORD);

    expect(await db.user.count({ where: { id: me.id } })).toBe(0);
    expect(
      (await db.storageDeletion.findMany({ select: { key: true } }))
        .map((row) => row.key)
        .sort(),
    ).toEqual([...keys].sort());
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();

    // 次のついでの掃除で消える
    expect(await purgeStorageDeletions()).toBe(2);
    expect(await db.storageDeletion.count()).toBe(0);
    for (const key of keys) await expectS3Missing(key);
  });
});
