import { describe, expect, it } from "vitest";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { PRESET_EXERCISES } from "@/server/exercises/presets";
import {
  countNewPosts,
  listExploreTimeline,
  listHomeTimeline,
} from "./timeline-service";

const BENCH = PRESET_EXERCISES.find((e) => e.name === "ベンチプレス")!.id;
const page = (cursor: string | null = null, limit = 20) => ({ cursor, limit });

async function createUser(handle: string): Promise<string> {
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
  return id;
}

const follow = (followerId: string, followeeId: string) =>
  db.follow.create({ data: { followerId, followeeId } });

/** 投稿を作る（ID は UUIDv7 なので、作った順に新しくなる） */
async function createPost(
  userId: string,
  body: string,
  workoutId: string | null = null,
): Promise<string> {
  const id = newId();
  await db.post.create({ data: { id, userId, body, workoutId } });
  return id;
}

async function createWorkout(userId: string): Promise<string> {
  const id = newId();
  const startedAt = new Date("2026-12-01T01:00:00.000Z");
  await db.workout.create({
    data: {
      id,
      userId,
      performedOn: new Date("2026-12-01T00:00:00.000Z"),
      startedAt,
      finishedAt: new Date(startedAt.getTime() + 45 * 60_000),
      clientUpdatedAt: startedAt,
      exercises: {
        create: [
          {
            id: newId(),
            exerciseId: BENCH,
            sortOrder: 0,
            clientUpdatedAt: startedAt,
            sets: {
              create: [0, 1, 2].map((i) => ({
                id: newId(),
                sortOrder: i,
                weightKg: 80,
                reps: 8,
                // 3 セット目は未完了（カードに数えない）
                completedAt: i < 2 ? startedAt : null,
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

describe("listHomeTimeline（F-55）", () => {
  it("自分とフォロー中のユーザーの投稿だけを、新しい順に返す", async () => {
    const me = await createUser("me");
    const friend = await createUser("friend");
    const stranger = await createUser("stranger");
    await follow(me, friend);
    // 相手が自分をフォローしていても、自分がフォローしていなければホームには出ない
    await follow(stranger, me);

    const mine = await createPost(me, "自分の投稿");
    const friends = await createPost(friend, "フォロー中の投稿");
    await createPost(stranger, "フォローしていない人の投稿");

    const result = await listHomeTimeline(me, page());
    expect(result.items.map((post) => post.id)).toEqual([friends, mine]);
    expect(result.nextCursor).toBeNull();
    expect(result.items[0].author).toEqual({
      id: friend,
      handle: "friend",
      displayName: "friendさん",
      avatarUrl: null,
    });
  });
});

describe("listExploreTimeline（F-56）", () => {
  it("全員の投稿を返す", async () => {
    const a = await createUser("a");
    const b = await createUser("b");
    const first = await createPost(a, "1");
    const second = await createPost(b, "2");
    expect(
      (await listExploreTimeline(page(), null)).items.map((post) => post.id),
    ).toEqual([second, first]);
  });

  it("カーソルで続きを取ると、重複も欠落もない（45 件を 20 件ずつ）", async () => {
    const user = await createUser("many");
    const ids: string[] = [];
    for (let i = 0; i < 45; i++) ids.push(await createPost(user, `投稿 ${i}`));
    const newestFirst = [...ids].reverse();

    const seen: string[] = [];
    let cursor: string | null = null;
    const sizes: number[] = [];
    do {
      const result = await listExploreTimeline(page(cursor), null);
      sizes.push(result.items.length);
      seen.push(...result.items.map((post) => post.id));
      cursor = result.nextCursor;
    } while (cursor);

    expect(sizes).toEqual([20, 20, 5]);
    expect(seen).toEqual(newestFirst);
  });

  it("続きを取る間に新しい投稿が増えても、続きはずれない", async () => {
    const user = await createUser("u");
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push(await createPost(user, `${i}`));
    const first = await listExploreTimeline(page(null, 2), null);
    await createPost(user, "あとから来た投稿");
    const second = await listExploreTimeline(page(first.nextCursor, 2), null);
    expect(first.items.map((p) => p.id)).toEqual([ids[2], ids[1]]);
    expect(second.items.map((p) => p.id)).toEqual([ids[0]]);
  });

  it("画像（並び順）とワークアウトの簡易カード（完了したセットだけ）を付ける", async () => {
    const user = await createUser("u");
    const workoutId = await createWorkout(user);
    const postId = await createPost(user, "", workoutId);
    for (const sortOrder of [1, 0]) {
      await db.postImage.create({
        data: {
          id: newId(),
          postId,
          userId: user,
          originalKey: `k/${sortOrder}/d`,
          thumbnailKey: `k/${sortOrder}/t`,
          width: 100 + sortOrder,
          height: 100,
          sortOrder,
        },
      });
    }

    const [item] = (await listExploreTimeline(page(), null)).items;
    expect(item.images.map((image) => image.width)).toEqual([100, 101]);
    expect(item.workout).toEqual({
      id: workoutId,
      performedOn: "2026-12-01",
      durationMinutes: 45,
      volumeKg: 1280,
      exercises: [{ name: "ベンチプレス", summary: "80kg × 8 回 × 2 セット" }],
    });
  });
});

describe("countNewPosts（F-57 新着表示）", () => {
  it("表示中の先頭より新しい、自分以外の投稿を数える。ホームはフォロー中だけ", async () => {
    const me = await createUser("me");
    const friend = await createUser("friend");
    const stranger = await createUser("stranger");
    await follow(me, friend);
    const top = await createPost(friend, "表示中の先頭");
    await createPost(me, "自分の新しい投稿");
    await createPost(friend, "フォロー中の新しい投稿");
    await createPost(stranger, "フォローしていない人の新しい投稿");

    expect(await countNewPosts("home", me, top)).toBe(1);
    expect(await countNewPosts("explore", me, top)).toBe(2);
    // ログインしていなければ、全員の分を数える
    expect(await countNewPosts("explore", null, top)).toBe(3);
  });
});

describe("タイムラインの性能（非機能要件：初回表示 2 秒以内）", () => {
  it(
    "投稿 500 件・それぞれワークアウト付きでも、1 ページ目を 2 秒より十分短く返す",
    { timeout: 120_000 },
    async () => {
      const user = await createUser("heavy");
      const workoutIds: string[] = [];
      for (let i = 0; i < 20; i++) workoutIds.push(await createWorkout(user));
      await db.post.createMany({
        data: Array.from({ length: 500 }, (_, i) => ({
          id: newId(),
          userId: user,
          body: `投稿 ${i}`,
          workoutId: workoutIds[i % workoutIds.length],
        })),
      });

      const started = performance.now();
      const result = await listExploreTimeline(page(), null);
      const elapsed = performance.now() - started;

      expect(result.items).toHaveLength(20);
      expect(result.items.every((post) => post.workout !== null)).toBe(true);
      expect(elapsed).toBeLessThan(500);
    },
  );
});
