import "server-only";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import type { CommentData } from "@/lib/validation/comment";
import { assertEmailVerified } from "@/server/auth/email-verification";
import { db } from "@/server/db";
import { withDeadlockRetry } from "@/server/db-retry";
import {
  notify,
  removeCommentNotifications,
  removeLikeNotification,
} from "@/server/notifications/notification-service";

/**
 * いいね（F-60）とコメント・返信（F-61〜F-63）。
 * 操作にはメールアドレスの確認が必要（F-02）。見るのは誰でも（投稿詳細はログイン不要）。
 */

const POST_NOT_FOUND = "投稿が見つかりませんでした";
const COMMENT_NOT_FOUND = "コメントが見つかりませんでした";

type Actor = { id: string; emailVerified: boolean };

export type LikeState = { liked: boolean; likeCount: number };

/** 投稿ごとのいいね数・コメント数・見ている人がいいね済みか（一覧と詳細で使う） */
export type PostReactions = {
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
};

/** 投稿があるか確かめ、投稿者の ID を返す（通知の受け取り手） */
async function findPostAuthor(postId: string): Promise<string> {
  const post = await db.post.findUnique({
    where: { id: postId },
    select: { userId: true },
  });
  if (!post) throw new AppError("NOT_FOUND", POST_NOT_FOUND);
  return post.userId;
}

const countLikes = (postId: string) => db.like.count({ where: { postId } });

/**
 * いいねする（冪等）。すでにいいね済みでも二重にはならない（主キーと skipDuplicates）。
 * 同時に 2 回押されても、どちらも成功として扱う。投稿者に通知する（実際に増えたときだけ。F-80）。
 */
export async function likePost(
  user: Actor,
  postId: string,
): Promise<LikeState> {
  assertEmailVerified(user);
  const authorId = await findPostAuthor(postId);
  await withDeadlockRetry(() =>
    db.$transaction(async (tx) => {
      const { count } = await tx.like.createMany({
        data: [{ userId: user.id, postId }],
        skipDuplicates: true,
      });
      // すでにいいね済みだったときは、通知を重ねない
      if (count > 0) {
        await notify(tx, {
          recipientId: authorId,
          actorId: user.id,
          type: "LIKE",
          postId,
        });
      }
    }),
  );
  return { liked: true, likeCount: await countLikes(postId) };
}

/** いいねを取り消す（冪等。いいねしていなくても成功）。いいねの通知も消す */
export async function unlikePost(
  user: Actor,
  postId: string,
): Promise<LikeState> {
  assertEmailVerified(user);
  await findPostAuthor(postId);
  await withDeadlockRetry(() =>
    db.$transaction(async (tx) => {
      await tx.like.deleteMany({ where: { userId: user.id, postId } });
      await removeLikeNotification(tx, user.id, postId);
    }),
  );
  return { liked: false, likeCount: await countLikes(postId) };
}

/**
 * コメント・返信を書く。返信は 1 段まで：返信への返信は、元のコメントへの返信として
 * 相手の「@ユーザー」を付けて並べる（F-62）。削除されたコメントには返信できない。
 * 通知（F-80）：最上位のコメントは投稿者へ、返信は返信された人へ（投稿者には送らない）。
 */
export async function createComment(
  user: Actor,
  input: CommentData,
): Promise<string> {
  assertEmailVerified(user);
  const authorId = await findPostAuthor(input.postId);

  let parentId: string | null = null;
  let replyToUserId: string | null = null;
  // 返信された人（返信したコメントの書き手。退会していれば null）
  let repliedUserId: string | null = null;
  if (input.parentId) {
    const target = await db.comment.findFirst({
      where: { id: input.parentId, postId: input.postId, deletedAt: null },
      select: { id: true, parentId: true, userId: true },
    });
    if (!target) throw new AppError("NOT_FOUND", COMMENT_NOT_FOUND);
    repliedUserId = target.userId;
    if (target.parentId) {
      // 返信への返信：最上位のコメントに並べ、相手を @ で示す
      parentId = target.parentId;
      replyToUserId = target.userId;
    } else {
      parentId = target.id;
    }
  }

  const id = newId();
  await db.$transaction(async (tx) => {
    await tx.comment.create({
      data: {
        id,
        postId: input.postId,
        userId: user.id,
        parentId,
        replyToUserId,
        body: input.body,
      },
    });
    await notify(tx, {
      recipientId: input.parentId ? repliedUserId : authorId,
      actorId: user.id,
      type: input.parentId ? "REPLY" : "COMMENT",
      postId: input.postId,
      commentId: id,
    });
  });
  return id;
}

/**
 * 自分のコメントを消す。他人のもの・存在しないもの・消したものは NOT_FOUND（F-63）。
 * - 返信が付いた最上位のコメントは、本文を消して「このコメントは削除されました」と表示する（論理削除）
 * - それ以外は行ごと消す。返信を消して、論理削除した親に返信が残らなくなったら、親も消す
 */
export async function deleteComment(
  userId: string,
  commentId: string,
): Promise<void> {
  await db.$transaction(async (tx) => {
    const comment = await tx.comment.findFirst({
      where: { id: commentId, userId, deletedAt: null },
      select: {
        id: true,
        parentId: true,
        _count: { select: { replies: true } },
      },
    });
    if (!comment) throw new AppError("NOT_FOUND", COMMENT_NOT_FOUND);

    if (comment.parentId === null && comment._count.replies > 0) {
      await tx.comment.update({
        where: { id: comment.id },
        data: { deletedAt: new Date(), body: "" },
      });
      // 行は残るので、このコメントの通知は自分で消す（行ごと消す場合は外部キーで消える）
      await removeCommentNotifications(tx, comment.id);
      return;
    }

    await tx.comment.delete({ where: { id: comment.id } });
    if (comment.parentId) {
      // 論理削除した親に、返信が 1 つも残っていなければ、親も消す
      await tx.comment.deleteMany({
        where: {
          id: comment.parentId,
          deletedAt: { not: null },
          replies: { none: {} },
        },
      });
    }
  });
}

/** 表示用のコメント */
export type CommentView = {
  id: string;
  /** 退会したユーザーなら null（「削除されたユーザー」と表示） */
  author: { handle: string; displayName: string } | null;
  /** 返信への返信のとき、相手のユーザーID（@ を付けて表示） */
  replyToHandle: string | null;
  /** 削除されたコメントなら null（「このコメントは削除されました」と表示） */
  body: string | null;
  /** ISO 8601 */
  createdAt: string;
  isMine: boolean;
};

export type CommentThread = CommentView & { replies: CommentView[] };

/** 投稿のコメント。最上位のコメントを古い順に、その下に返信を古い順に並べる */
export async function listComments(
  postId: string,
  viewerId: string | null,
): Promise<CommentThread[]> {
  const rows = await db.comment.findMany({
    where: { postId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      parentId: true,
      body: true,
      deletedAt: true,
      createdAt: true,
      userId: true,
      user: { select: { handle: true, displayName: true } },
      replyToUser: { select: { handle: true } },
    },
  });
  const toView = (row: (typeof rows)[number]): CommentView => ({
    id: row.id,
    author: row.user,
    replyToHandle: row.replyToUser?.handle ?? null,
    body: row.deletedAt ? null : row.body,
    createdAt: row.createdAt.toISOString(),
    isMine: viewerId !== null && row.userId === viewerId && !row.deletedAt,
  });

  const threads = new Map<string, CommentThread>();
  for (const row of rows) {
    if (row.parentId === null)
      threads.set(row.id, { ...toView(row), replies: [] });
  }
  for (const row of rows) {
    if (row.parentId) threads.get(row.parentId)?.replies.push(toView(row));
  }
  return [...threads.values()];
}

/**
 * 投稿ごとのいいね数・コメント数（削除されたものは数えない）・見ている人がいいね済みか。
 * タイムラインの 1 ページ分（20 件）をまとめて数える（1 件ずつ数えない）。
 */
export async function getReactions(
  postIds: string[],
  viewerId: string | null,
): Promise<Map<string, PostReactions>> {
  if (postIds.length === 0) return new Map();
  const [likes, comments, mine] = await Promise.all([
    db.like.groupBy({
      by: ["postId"],
      where: { postId: { in: postIds } },
      _count: { _all: true },
    }),
    db.comment.groupBy({
      by: ["postId"],
      where: { postId: { in: postIds }, deletedAt: null },
      _count: { _all: true },
    }),
    viewerId
      ? db.like.findMany({
          where: { userId: viewerId, postId: { in: postIds } },
          select: { postId: true },
        })
      : Promise.resolve([]),
  ]);
  const likeCounts = new Map(likes.map((r) => [r.postId, r._count._all]));
  const commentCounts = new Map(comments.map((r) => [r.postId, r._count._all]));
  const liked = new Set(mine.map((r) => r.postId));
  return new Map(
    postIds.map((id) => [
      id,
      {
        likeCount: likeCounts.get(id) ?? 0,
        commentCount: commentCounts.get(id) ?? 0,
        likedByMe: liked.has(id),
      },
    ]),
  );
}
