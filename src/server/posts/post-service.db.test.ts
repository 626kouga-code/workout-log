import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { PRESET_EXERCISES } from "@/server/exercises/presets";
import { getObjectBytes, putObject } from "@/server/storage/s3";
import { deleteWorkout } from "@/server/workouts/edit-service";
import {
  createPost,
  deletePost,
  getPostDetail,
  listPostableWorkouts,
} from "./post-service";

const BENCH = PRESET_EXERCISES.find((e) => e.name === "ベンチプレス")!.id;

type TestUser = { id: string; emailVerified: boolean };

async function createUser(
  handle: string,
  emailVerified = true,
): Promise<TestUser> {
  const id = newId();
  await db.user.create({
    data: {
      id,
      email: `${handle}@example.com`,
      passwordHash: "x",
      handle,
      displayName: `${handle}さん`,
      emailVerifiedAt: emailVerified ? new Date() : null,
    },
  });
  return { id, emailVerified };
}

/** アップロード済み（まだ投稿に使われていない）の画像。S3 にも小さなファイルを置く */
async function uploadedImage(userId: string): Promise<string> {
  const id = newId();
  const base = `post-images/${userId}/${id}`;
  await putObject(`${base}/display.webp`, Buffer.from("d"), "image/webp");
  await putObject(`${base}/thumb.webp`, Buffer.from("t"), "image/webp");
  await db.postImage.create({
    data: {
      id,
      userId,
      originalKey: `${base}/display.webp`,
      thumbnailKey: `${base}/thumb.webp`,
      width: 640,
      height: 480,
    },
  });
  return id;
}

type SetSpec = { weightKg: number; reps: number; completed?: boolean };

/** ワークアウト（ベンチプレスのセットつき）を作る */
async function createWorkout(
  userId: string,
  {
    day = "2026-12-01",
    finished = true,
    sets = [{ weightKg: 80, reps: 8 }],
  }: { day?: string; finished?: boolean; sets?: SetSpec[] } = {},
): Promise<string> {
  const id = newId();
  const startedAt = new Date(`${day}T01:00:00.000Z`);
  await db.workout.create({
    data: {
      id,
      userId,
      performedOn: new Date(`${day}T00:00:00.000Z`),
      startedAt,
      finishedAt: finished ? new Date(startedAt.getTime() + 50 * 60_000) : null,
      clientUpdatedAt: startedAt,
      exercises: {
        create: [
          {
            id: newId(),
            exerciseId: BENCH,
            sortOrder: 0,
            clientUpdatedAt: startedAt,
            sets: {
              create: sets.map((set, i) => ({
                id: newId(),
                sortOrder: i,
                weightKg: set.weightKg,
                reps: set.reps,
                completedAt: set.completed === false ? null : startedAt,
                clientUpdatedAt: startedAt,
              })),
            },
          },
        ],
      },
    },
  });
  return id;
}

const post = (
  overrides: Partial<{
    body: string;
    imageIds: string[];
    workoutId: string | null;
  }> = {},
) => ({ body: "今日も頑張った", imageIds: [], workoutId: null, ...overrides });

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  return error as AppError;
}

describe("createPost（F-50〜F-52）", () => {
  it("メールアドレスが未確認なら 403（EMAIL_NOT_VERIFIED）で、何も作らない", async () => {
    const user = await createUser("unverified", false);
    const error = await expectAppError(
      createPost(user, post()),
      "EMAIL_NOT_VERIFIED",
    );
    expect(error.message).toBe("メールアドレスの確認が必要です");
    expect(await db.post.count()).toBe(0);
  });

  it("本文・画像（指定した順）・ワークアウトを付けて投稿する", async () => {
    const user = await createUser("alice");
    const first = await uploadedImage(user.id);
    const second = await uploadedImage(user.id);
    const workoutId = await createWorkout(user.id);

    const id = await createPost(
      user,
      post({ imageIds: [second, first], workoutId }),
    );

    const saved = await db.post.findUniqueOrThrow({
      where: { id },
      include: { images: { orderBy: { sortOrder: "asc" } } },
    });
    expect(saved).toMatchObject({
      userId: user.id,
      body: "今日も頑張った",
      workoutId,
    });
    expect(saved.images.map((i) => [i.id, i.sortOrder])).toEqual([
      [second, 0],
      [first, 1],
    ]);
  });

  it("他人の画像・投稿済みの画像は使えず、投稿ごと取り消す", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const bobsImage = await uploadedImage(bob.id);
    const mine = await uploadedImage(alice.id);

    await expectAppError(
      createPost(alice, post({ imageIds: [mine, bobsImage] })),
      "VALIDATION_ERROR",
    );
    expect(await db.post.count()).toBe(0);
    // 取り消したので、自分の画像はまだ使える
    const id = await createPost(alice, post({ imageIds: [mine] }));
    // 投稿済みの画像は、別の投稿には使えない
    await expectAppError(
      createPost(alice, post({ imageIds: [mine] })),
      "VALIDATION_ERROR",
    );
    expect(await db.post.count()).toBe(1);
    expect(id).toBeTruthy();
  });

  it("添付できるのは自分の終了済みのワークアウトだけ", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const inProgress = await createWorkout(alice.id, { finished: false });
    const bobs = await createWorkout(bob.id);
    for (const workoutId of [inProgress, bobs, newId()]) {
      await expectAppError(
        createPost(alice, post({ workoutId })),
        "VALIDATION_ERROR",
      );
    }
    expect(await db.post.count()).toBe(0);
  });
});

describe("deletePost（F-53）", () => {
  it("自分の投稿を消すと、画像の行と S3 のファイルも消え、ワークアウトは残る", async () => {
    const user = await createUser("alice");
    const imageId = await uploadedImage(user.id);
    const workoutId = await createWorkout(user.id);
    const id = await createPost(user, post({ imageIds: [imageId], workoutId }));
    const image = await db.postImage.findUniqueOrThrow({
      where: { id: imageId },
    });

    await deletePost(user.id, id);

    expect(await db.post.count()).toBe(0);
    expect(await db.postImage.count()).toBe(0);
    await expect(getObjectBytes(image.originalKey)).rejects.toThrow();
    await expect(getObjectBytes(image.thumbnailKey)).rejects.toThrow();
    expect(await db.workout.count({ where: { id: workoutId } })).toBe(1);
  });

  it("他人の投稿・存在しない投稿は NOT_FOUND で、消さない", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const id = await createPost(bob, post());
    await expectAppError(deletePost(alice.id, id), "NOT_FOUND");
    await expectAppError(deletePost(alice.id, newId()), "NOT_FOUND");
    expect(await db.post.count()).toBe(1);
  });

  it("添付したワークアウトを消しても投稿は残り、添付だけ外れる", async () => {
    const user = await createUser("alice");
    const workoutId = await createWorkout(user.id);
    const id = await createPost(user, post({ body: "", workoutId }));

    await deleteWorkout(user.id, workoutId);

    const saved = await db.post.findUniqueOrThrow({ where: { id } });
    expect(saved.workoutId).toBeNull();
    expect((await getPostDetail(id, user.id)).workout).toBeNull();
  });
});

describe("getPostDetail（F-54）", () => {
  it("本文・投稿者・画像・ワークアウトのカード（まとめ・ボリューム・時間・更新した自己ベスト）を返す", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    // 前回 80kg×8（推定 1RM 101.33kg）。今回 80kg×8 を 2 セット、85kg×5 を 1 セット（最大重量だけ更新。
    // 85kg×5 の推定 1RM は 99.17kg で前回に届かない）。未完了のセットは数えない
    await createWorkout(alice.id, { day: "2026-11-28" });
    const workoutId = await createWorkout(alice.id, {
      day: "2026-12-01",
      sets: [
        { weightKg: 80, reps: 8 },
        { weightKg: 80, reps: 8 },
        { weightKg: 85, reps: 5 },
        { weightKg: 90, reps: 1, completed: false },
      ],
    });
    const imageId = await uploadedImage(alice.id);
    const id = await createPost(
      alice,
      post({ imageIds: [imageId], workoutId }),
    );

    const detail = await getPostDetail(id, bob.id);
    expect(detail).toMatchObject({
      id,
      body: "今日も頑張った",
      author: { id: alice.id, handle: "alice", displayName: "aliceさん" },
      images: [{ id: imageId, width: 640, height: 480 }],
      isMine: false,
      workout: {
        id: workoutId,
        performedOn: "2026-12-01",
        durationMinutes: 50,
        volumeKg: 1705, // 640 + 640 + 425
        exercises: [
          {
            name: "ベンチプレス",
            summary: "80kg × 8 回 × 2 セット、85kg × 5 回",
          },
        ],
        personalRecords: [
          {
            exerciseName: "ベンチプレス",
            types: ["maxWeight"],
          },
        ],
      },
    });
    expect((await getPostDetail(id, alice.id)).isMine).toBe(true);
    expect((await getPostDetail(id, null)).isMine).toBe(false);
  });

  it("存在しない投稿は NOT_FOUND", async () => {
    await expectAppError(getPostDetail(newId(), null), "NOT_FOUND");
  });
});

describe("listPostableWorkouts", () => {
  it("自分の終了済みのワークアウトを新しい順に返す（記録中・他人は除く）", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const older = await createWorkout(alice.id, { day: "2026-11-20" });
    const newer = await createWorkout(alice.id, { day: "2026-12-01" });
    await createWorkout(alice.id, { day: "2026-12-02", finished: false });
    await createWorkout(bob.id);

    expect(await listPostableWorkouts(alice.id)).toEqual([
      { id: newer, performedOn: "2026-12-01", exerciseNames: ["ベンチプレス"] },
      { id: older, performedOn: "2026-11-20", exerciseNames: ["ベンチプレス"] },
    ]);
  });
});
