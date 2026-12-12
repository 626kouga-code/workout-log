import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { isId } from "@/lib/id";
import { PAGE_SIZE, type Page } from "@/lib/pagination";
import { assertEmailVerified } from "@/server/auth/email-verification";
import { db } from "@/server/db";
import { withDeadlockRetry } from "@/server/db-retry";
import {
  notify,
  removeFollowNotification,
} from "@/server/notifications/notification-service";
import {
  toUserSummary,
  USER_SUMMARY_SELECT,
  type UserSummary,
} from "./profile-service";

/**
 * フォロー・解除（F-72）とフォロー・フォロワー一覧（F-73）。
 * フォローはメールアドレスの確認が必要（F-02）。自分自身はフォローできない。
 * 一覧は誰でも（未ログインでも）見られる。
 */

const USER_NOT_FOUND = "ユーザーが見つかりませんでした";
const CANNOT_FOLLOW_SELF = "自分自身はフォローできません";

type Actor = { id: string; emailVerified: boolean };

export type FollowState = { following: boolean; followerCount: number };

/** フォロー・フォロワー一覧の 1 人 */
export type FollowListUser = UserSummary & { bio: string };

/** フォローする相手を調べる。いなければ NOT_FOUND、自分なら VALIDATION_ERROR */
async function findFollowee(user: Actor, handle: string): Promise<string> {
  assertEmailVerified(user);
  const target = await db.user.findUnique({
    where: { handle },
    select: { id: true },
  });
  if (!target) throw new AppError("NOT_FOUND", USER_NOT_FOUND);
  if (target.id === user.id) {
    throw new AppError("VALIDATION_ERROR", CANNOT_FOLLOW_SELF);
  }
  return target.id;
}

const countFollowers = (followeeId: string) =>
  db.follow.count({ where: { followeeId } });

/**
 * フォローする（冪等）。すでにフォロー中でも二重にはならない（主キーと skipDuplicates）。
 * 同時に 2 回押されても、どちらも成功として扱う。フォローされた人に通知する（実際に増えたときだけ）。
 */
export async function follow(
  user: Actor,
  handle: string,
): Promise<FollowState> {
  const followeeId = await findFollowee(user, handle);
  await withDeadlockRetry(() =>
    db.$transaction(async (tx) => {
      const { count } = await tx.follow.createMany({
        data: [{ followerId: user.id, followeeId }],
        skipDuplicates: true,
      });
      // すでにフォロー中だったときは、通知を重ねない
      if (count > 0) {
        await notify(tx, {
          recipientId: followeeId,
          actorId: user.id,
          type: "FOLLOW",
        });
      }
    }),
  );
  return { following: true, followerCount: await countFollowers(followeeId) };
}

/** フォローを解除する（冪等。フォローしていなくても成功）。フォローされた通知も消す */
export async function unfollow(
  user: Actor,
  handle: string,
): Promise<FollowState> {
  const followeeId = await findFollowee(user, handle);
  await withDeadlockRetry(() =>
    db.$transaction(async (tx) => {
      await tx.follow.deleteMany({
        where: { followerId: user.id, followeeId },
      });
      await removeFollowNotification(tx, user.id, followeeId);
    }),
  );
  return { following: false, followerCount: await countFollowers(followeeId) };
}

/**
 * 一覧のカーソル。フォローした日時（ミリ秒）と相手のユーザー ID を「.」でつなぐ。
 * 同じ時刻のフォローがあっても、重複・欠落なく続きを取れるようにする。
 */
type FollowCursor = { createdAt: Date; userId: string };

function encodeCursor(cursor: FollowCursor): string {
  return `${cursor.createdAt.getTime()}.${cursor.userId}`;
}

/** 形式が正しくないカーソルは null（最初のページ）として扱う */
export function decodeFollowCursor(value: string | null): FollowCursor | null {
  const match = value?.match(/^(\d{1,15})\.(.+)$/);
  if (!match || !isId(match[2])) return null;
  return { createdAt: new Date(Number(match[1])), userId: match[2] };
}

/** フォロー中の一覧（その人がフォローしている人）。新しくフォローした順。いなければ null */
export function listFollowing(
  handle: string,
  cursor: string | null,
  limit = PAGE_SIZE,
): Promise<Page<FollowListUser> | null> {
  return listFollows(handle, "following", cursor, limit);
}

/** フォロワーの一覧（その人をフォローしている人）。新しくフォローされた順。いなければ null */
export function listFollowers(
  handle: string,
  cursor: string | null,
  limit = PAGE_SIZE,
): Promise<Page<FollowListUser> | null> {
  return listFollows(handle, "followers", cursor, limit);
}

async function listFollows(
  handle: string,
  kind: "following" | "followers",
  rawCursor: string | null,
  limit: number,
): Promise<Page<FollowListUser> | null> {
  const owner = await db.user.findUnique({
    where: { handle },
    select: { id: true },
  });
  if (!owner) return null;

  // 一覧に出す相手の列（フォロー中なら followee、フォロワーなら follower）
  const self = kind === "following" ? "followerId" : "followeeId";
  const other = kind === "following" ? "followeeId" : "followerId";
  const cursor = decodeFollowCursor(rawCursor);
  const where: Prisma.FollowWhereInput = {
    [self]: owner.id,
    ...(cursor && {
      OR: [
        { createdAt: { lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, [other]: { lt: cursor.userId } },
      ],
    }),
  };
  const select = { ...USER_SUMMARY_SELECT, bio: true } as const;
  const rows = await db.follow.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { [other]: "desc" }],
    take: limit + 1,
    select: {
      createdAt: true,
      followee: { select },
      follower: { select },
    },
  });

  const users = rows.slice(0, limit).map((row) => ({
    createdAt: row.createdAt,
    user: kind === "following" ? row.followee : row.follower,
  }));
  const last = users.at(-1);
  return {
    items: users.map(({ user }) => ({ ...toUserSummary(user), bio: user.bio })),
    nextCursor:
      rows.length > limit && last
        ? encodeCursor({ createdAt: last.createdAt, userId: last.user.id })
        : null,
  };
}
