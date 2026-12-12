import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { newId } from "@/lib/id";
import { toPage, type Page, type PageParams } from "@/lib/pagination";
import { assertEmailVerified } from "@/server/auth/email-verification";
import { db } from "@/server/db";
import {
  toUserSummary,
  USER_SUMMARY_SELECT,
  type UserSummary,
} from "@/server/users/profile-service";

/**
 * 通知（F-80・F-81）。いいね・コメント・返信・フォローのときに、それぞれのサービスから作る。
 * - 自分の操作は通知しない（受け取る人＝操作した人なら作らない）
 * - いいねの取り消し・フォローの解除では、その通知も消す（繰り返しても通知が溜まらないように）
 * - 返信は、返信された人だけに通知する（投稿者には送らない）
 * 見られるのはメールアドレスを確認した本人だけ（docs/11）。
 */

export type NotificationType = "LIKE" | "COMMENT" | "REPLY" | "FOLLOW";

type Actor = { id: string; emailVerified: boolean };

/** 通知を作る・消す処理は、元の操作と同じトランザクションの中で行う */
type Tx = Prisma.TransactionClient;

/** 本文の冒頭として出す長さ */
export const EXCERPT_LENGTH = 40;

export async function notify(
  tx: Tx,
  input: {
    recipientId: string | null;
    actorId: string;
    type: NotificationType;
    postId?: string;
    commentId?: string;
  },
): Promise<void> {
  // 退会した人（コメントの書き手が NULL）・自分の操作には作らない
  if (!input.recipientId || input.recipientId === input.actorId) return;
  await tx.notification.create({
    data: {
      id: newId(),
      recipientId: input.recipientId,
      actorId: input.actorId,
      type: input.type,
      postId: input.postId ?? null,
      commentId: input.commentId ?? null,
    },
  });
}

/** いいねを取り消したとき、その通知を消す */
export async function removeLikeNotification(
  tx: Tx,
  actorId: string,
  postId: string,
): Promise<void> {
  await tx.notification.deleteMany({
    where: { actorId, type: "LIKE", postId },
  });
}

/** フォローを解除したとき、その通知を消す */
export async function removeFollowNotification(
  tx: Tx,
  actorId: string,
  recipientId: string,
): Promise<void> {
  await tx.notification.deleteMany({
    where: { actorId, type: "FOLLOW", recipientId },
  });
}

/** コメントを（論理）削除したとき、そのコメントの通知を消す（行ごと消した分は外部キーで消える） */
export async function removeCommentNotifications(
  tx: Tx,
  commentId: string,
): Promise<void> {
  await tx.notification.deleteMany({ where: { commentId } });
}

/** 通知一覧（S-30）の 1 件 */
export type NotificationView = {
  id: string;
  type: NotificationType;
  /** 操作した人 */
  actor: UserSummary;
  postId: string | null;
  commentId: string | null;
  /** いいねなら投稿の本文、コメント・返信ならコメントの本文の冒頭。フォロー・本文なしなら null */
  excerpt: string | null;
  /** ISO 8601 */
  createdAt: string;
  read: boolean;
};

function excerptOf(text: string | null | undefined): string | null {
  if (!text) return null;
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  if (chars.length === 0) return null;
  return chars.length > EXCERPT_LENGTH
    ? `${chars.slice(0, EXCERPT_LENGTH).join("")}…`
    : chars.join("");
}

/** 自分の通知を新しい順に 1 ページ分。メールアドレスが未確認なら EMAIL_NOT_VERIFIED */
export async function listNotifications(
  user: Actor,
  { cursor, limit }: PageParams,
): Promise<Page<NotificationView>> {
  assertEmailVerified(user);
  const rows = await db.notification.findMany({
    where: { recipientId: user.id, ...(cursor && { id: { lt: cursor } }) },
    orderBy: { id: "desc" },
    take: limit + 1,
    select: {
      id: true,
      type: true,
      postId: true,
      commentId: true,
      readAt: true,
      createdAt: true,
      actor: { select: USER_SUMMARY_SELECT },
      post: { select: { body: true } },
      comment: { select: { body: true } },
    },
  });
  const page = toPage(rows, limit, (row) => row.id);
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((row) => ({
      id: row.id,
      type: row.type as NotificationType,
      actor: toUserSummary(row.actor),
      postId: row.postId,
      commentId: row.commentId,
      excerpt: excerptOf(
        row.type === "LIKE" ? row.post?.body : row.comment?.body,
      ),
      createdAt: row.createdAt.toISOString(),
      read: row.readAt !== null,
    })),
  };
}

/** 未読の数（F-81）。メールアドレスが未確認なら通知を見られないので 0 */
export async function countUnread(user: Actor): Promise<number> {
  if (!user.emailVerified) return 0;
  return db.notification.count({
    where: { recipientId: user.id, readAt: null },
  });
}

/** 未読をまとめて既読にする（通知一覧を開いたとき）。既読にした数を返す */
export async function markAllRead(
  user: Actor,
  now: Date = new Date(),
): Promise<number> {
  assertEmailVerified(user);
  const { count } = await db.notification.updateMany({
    where: { recipientId: user.id, readAt: null },
    data: { readAt: now },
  });
  return count;
}
