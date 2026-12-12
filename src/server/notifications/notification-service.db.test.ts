import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { deletePost } from "@/server/posts/post-service";
import {
  createComment,
  deleteComment,
  likePost,
  unlikePost,
} from "@/server/posts/reaction-service";
import { follow, unfollow } from "@/server/users/follow-service";
import {
  countUnread,
  listNotifications,
  markAllRead,
} from "./notification-service";

// MySQL を使う結合テスト（F-80・F-81）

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

async function createPost(
  userId: string,
  body = "今日は胸の日",
): Promise<string> {
  const id = newId();
  await db.post.create({ data: { id, userId, body } });
  return id;
}

const comment = (
  postId: string,
  body: string,
  parentId: string | null = null,
) => ({
  postId,
  body,
  parentId,
});

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

const PAGE = { cursor: null, limit: 20 };

/** 受け取った通知を [種類, 操作した人, 本文の冒頭] で */
async function received(user: Actor) {
  const page = await listNotifications(user, PAGE);
  return page.items.map((n) => [n.type, n.actor.handle, n.excerpt]);
}

describe("通知が作られる（F-80）", () => {
  it("いいね・コメント・フォローで、投稿者に新しい順に届く", async () => {
    const author = await createUser("author");
    const fan = await createUser("fan");
    const postId = await createPost(author.id);

    await follow(fan, "author");
    await likePost(fan, postId);
    await createComment(fan, comment(postId, "ナイスです！"));

    expect(await received(author)).toEqual([
      ["COMMENT", "fan", "ナイスです！"],
      ["LIKE", "fan", "今日は胸の日"],
      ["FOLLOW", "fan", null],
    ]);
    expect(await countUnread(author)).toBe(3);
    // 操作した側には届かない
    expect(await countUnread(fan)).toBe(0);
  });

  it("返信は返信された人だけに届く（投稿者には送らない）。返信への返信は、その返信の書き手へ", async () => {
    const author = await createUser("author");
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const postId = await createPost(author.id);

    const top = await createComment(alice, comment(postId, "親"));
    const reply = await createComment(bob, comment(postId, "返信", top));
    await createComment(alice, comment(postId, "返信への返信", reply));

    expect(await received(author)).toEqual([["COMMENT", "alice", "親"]]);
    expect(await received(alice)).toEqual([["REPLY", "bob", "返信"]]);
    expect(await received(bob)).toEqual([["REPLY", "alice", "返信への返信"]]);
  });

  it("自分の操作は通知しない（自分の投稿へのいいね・コメント、自分のコメントへの返信）", async () => {
    const author = await createUser("author");
    const postId = await createPost(author.id);
    await likePost(author, postId);
    const top = await createComment(author, comment(postId, "自分で"));
    await createComment(author, comment(postId, "自分に返信", top));
    expect(await db.notification.count()).toBe(0);
  });
});

describe("取り消し・削除で消える", () => {
  it("いいねの取り消し・フォローの解除で通知も消え、繰り返しても 1 件まで（同時に押しても）", async () => {
    const author = await createUser("author");
    const fan = await createUser("fan");
    const postId = await createPost(author.id);

    await likePost(fan, postId);
    await unlikePost(fan, postId);
    expect(await countUnread(author)).toBe(0);
    await likePost(fan, postId);
    await Promise.all([likePost(fan, postId), likePost(fan, postId)]);

    await follow(fan, "author");
    await unfollow(fan, "author");
    await follow(fan, "author");
    await Promise.all([follow(fan, "author"), follow(fan, "author")]);

    expect((await received(author)).map(([type]) => type).sort()).toEqual([
      "FOLLOW",
      "LIKE",
    ]);
  });

  it("コメントを消すと（返信が残る論理削除でも）その通知は消え、投稿を消すとその投稿の通知も消える", async () => {
    const author = await createUser("author");
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const postId = await createPost(author.id);

    const top = await createComment(alice, comment(postId, "親"));
    await createComment(bob, comment(postId, "返信", top));
    // 返信があるので論理削除になる
    await deleteComment(alice.id, top);
    expect(await received(author)).toEqual([]);
    expect(await received(alice)).toEqual([["REPLY", "bob", "返信"]]);

    await likePost(alice, postId);
    await deletePost(author.id, postId);
    expect(await db.notification.count()).toBe(0);
  });
});

describe("一覧・未読（F-80・F-81）", () => {
  it("カーソルで続きを重複・欠落なく取れ、本文の冒頭は 40 文字まで", async () => {
    const author = await createUser("author");
    const postId = await createPost(author.id, "あ".repeat(60));
    for (let i = 0; i < 5; i++) {
      await likePost(await createUser(`fan${i}`), postId);
    }

    const first = await listNotifications(author, { cursor: null, limit: 3 });
    const second = await listNotifications(author, {
      cursor: first.nextCursor,
      limit: 3,
    });
    const handles = [...first.items, ...second.items].map(
      (n) => n.actor.handle,
    );
    expect(handles).toEqual(["fan4", "fan3", "fan2", "fan1", "fan0"]);
    expect(second.nextCursor).toBeNull();
    expect(first.items[0].excerpt).toBe(`${"あ".repeat(40)}…`);
  });

  it("既読にすると未読数が 0 になり、一覧では既読になる。ほかの人の通知は変えない", async () => {
    const author = await createUser("author");
    const other = await createUser("other");
    const fan = await createUser("fan");
    await follow(fan, "author");
    await follow(fan, "other");

    expect(await markAllRead(author)).toBe(1);
    expect(await countUnread(author)).toBe(0);
    expect((await listNotifications(author, PAGE)).items[0].read).toBe(true);
    expect(await countUnread(other)).toBe(1);
    // もう一度呼んでも何も起きない
    expect(await markAllRead(author)).toBe(0);
  });

  it("メールアドレスが未確認なら、一覧と既読化は 403（EMAIL_NOT_VERIFIED）、未読数は 0", async () => {
    const unverified = await createUser("unverified", false);
    const fan = await createUser("fan");
    // 未確認でもフォローはされる（受け取る側として）
    await follow(fan, "unverified");

    await expectAppError(
      listNotifications(unverified, PAGE),
      "EMAIL_NOT_VERIFIED",
    );
    await expectAppError(markAllRead(unverified), "EMAIL_NOT_VERIFIED");
    expect(await countUnread(unverified)).toBe(0);
  });
});
