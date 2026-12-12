import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { deletePost, getPostDetail } from "./post-service";
import {
  createComment,
  deleteComment,
  getReactions,
  likePost,
  listComments,
  unlikePost,
} from "./reaction-service";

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

async function createPost(userId: string): Promise<string> {
  const id = newId();
  await db.post.create({ data: { id, userId, body: "投稿" } });
  return id;
}

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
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

describe("いいね（F-60）", () => {
  it("メールアドレスが未確認なら 403（EMAIL_NOT_VERIFIED）で、いいねもコメントもできない", async () => {
    const author = await createUser("author");
    const unverified = await createUser("unverified", false);
    const postId = await createPost(author.id);

    await expectAppError(likePost(unverified, postId), "EMAIL_NOT_VERIFIED");
    await expectAppError(unlikePost(unverified, postId), "EMAIL_NOT_VERIFIED");
    await expectAppError(
      createComment(unverified, comment(postId, "こんにちは")),
      "EMAIL_NOT_VERIFIED",
    );
    expect(await db.like.count()).toBe(0);
    expect(await db.comment.count()).toBe(0);
  });

  it("2 回いいねしても二重にならず（同時に押しても）、取り消しも冪等", async () => {
    const author = await createUser("author");
    const fan = await createUser("fan");
    const postId = await createPost(author.id);

    const results = await Promise.all([
      likePost(fan, postId),
      likePost(fan, postId),
      likePost(fan, postId),
    ]);
    expect(results.every((r) => r.liked)).toBe(true);
    expect(await likePost(fan, postId)).toEqual({ liked: true, likeCount: 1 });
    expect(await db.like.count()).toBe(1);

    expect(await unlikePost(fan, postId)).toEqual({
      liked: false,
      likeCount: 0,
    });
    expect(await unlikePost(fan, postId)).toEqual({
      liked: false,
      likeCount: 0,
    });
  });

  it("いいね数は全員分を数え、存在しない投稿は NOT_FOUND", async () => {
    const author = await createUser("author");
    const a = await createUser("a");
    const b = await createUser("b");
    const postId = await createPost(author.id);
    await likePost(a, postId);
    expect(await likePost(b, postId)).toEqual({ liked: true, likeCount: 2 });
    await expectAppError(likePost(a, newId()), "NOT_FOUND");
  });
});

describe("コメント・返信（F-61・F-62）", () => {
  it("返信は 1 段まで：返信への返信は元のコメントに並べ、相手を @ で示す", async () => {
    const author = await createUser("author");
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const postId = await createPost(author.id);

    const top = await createComment(alice, comment(postId, "ナイス！"));
    const reply = await createComment(bob, comment(postId, "ほんとに", top));
    await createComment(alice, comment(postId, "でしょ", reply));

    const threads = await listComments(postId, alice.id);
    expect(threads).toHaveLength(1);
    expect(threads[0]).toMatchObject({
      body: "ナイス！",
      author: { handle: "alice", displayName: "aliceさん" },
      isMine: true,
    });
    expect(
      threads[0].replies.map((r) => [
        r.body,
        r.author?.handle,
        r.replyToHandle,
      ]),
    ).toEqual([
      ["ほんとに", "bob", null],
      ["でしょ", "alice", "bob"],
    ]);
    // 返信への返信も、親は最上位のコメント
    const rows = await db.comment.findMany({ where: { parentId: top } });
    expect(rows).toHaveLength(2);
  });

  it("別の投稿のコメント・削除されたコメントには返信できない", async () => {
    const author = await createUser("author");
    const alice = await createUser("alice");
    const postA = await createPost(author.id);
    const postB = await createPost(author.id);
    const onA = await createComment(alice, comment(postA, "A へのコメント"));
    await expectAppError(
      createComment(alice, comment(postB, "返信", onA)),
      "NOT_FOUND",
    );
    await expectAppError(
      createComment(alice, comment(newId(), "存在しない投稿")),
      "NOT_FOUND",
    );
  });
});

describe("コメントの削除（F-63）", () => {
  it("返信がなければ行ごと消え、他人のコメントは消せない", async () => {
    const author = await createUser("author");
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const postId = await createPost(author.id);
    const id = await createComment(alice, comment(postId, "消すコメント"));

    await expectAppError(deleteComment(bob.id, id), "NOT_FOUND");
    await deleteComment(alice.id, id);
    expect(await db.comment.count()).toBe(0);
    await expectAppError(deleteComment(alice.id, id), "NOT_FOUND");
  });

  it("返信が付いたコメントは「削除されました」と残し（本文も消す）、返信がすべて消えたら親も消える", async () => {
    const author = await createUser("author");
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const postId = await createPost(author.id);
    const top = await createComment(alice, comment(postId, "親のコメント"));
    const reply = await createComment(bob, comment(postId, "返信", top));

    await deleteComment(alice.id, top);
    const [thread] = await listComments(postId, alice.id);
    expect(thread).toMatchObject({ id: top, body: null, isMine: false });
    expect(thread.replies.map((r) => r.body)).toEqual(["返信"]);
    expect(
      (await db.comment.findUniqueOrThrow({ where: { id: top } })).body,
    ).toBe("");
    // 削除されたコメントには、もう返信できない
    await expectAppError(
      createComment(bob, comment(postId, "返信 2", top)),
      "NOT_FOUND",
    );

    await deleteComment(bob.id, reply);
    expect(await db.comment.count()).toBe(0);
  });

  it("投稿を消すと、いいね・コメント（返信も）も消える", async () => {
    const author = await createUser("author");
    const alice = await createUser("alice");
    const postId = await createPost(author.id);
    await likePost(alice, postId);
    const top = await createComment(alice, comment(postId, "親"));
    await createComment(author, comment(postId, "返信", top));

    await deletePost(author.id, postId);
    expect(await db.like.count()).toBe(0);
    expect(await db.comment.count()).toBe(0);
  });
});

describe("getReactions・投稿詳細", () => {
  it("投稿ごとのいいね数・コメント数（削除されたものは数えない）・自分がいいね済みかをまとめて返す", async () => {
    const author = await createUser("author");
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const p1 = await createPost(author.id);
    const p2 = await createPost(author.id);
    await likePost(alice, p1);
    await likePost(bob, p1);
    const top = await createComment(alice, comment(p1, "親"));
    await createComment(bob, comment(p1, "返信", top));
    await deleteComment(alice.id, top); // 返信があるので論理削除

    const reactions = await getReactions([p1, p2], alice.id);
    expect(reactions.get(p1)).toEqual({
      likeCount: 2,
      commentCount: 1,
      likedByMe: true,
    });
    expect(reactions.get(p2)).toEqual({
      likeCount: 0,
      commentCount: 0,
      likedByMe: false,
    });
    expect((await getReactions([p1], null)).get(p1)?.likedByMe).toBe(false);

    const detail = await getPostDetail(p1, null);
    expect(detail.reactions).toEqual({
      likeCount: 2,
      commentCount: 1,
      likedByMe: false,
    });
    expect(detail.comments).toHaveLength(1);
  });
});
