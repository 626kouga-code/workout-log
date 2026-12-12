import "server-only";
import { avatarKey, avatarUrl } from "@/lib/avatar";
import { monthOf, monthRange } from "@/lib/calendar";
import { jstToday } from "@/lib/date";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import type { AvatarCrop, ProfileData } from "@/lib/validation/profile";
import { db } from "@/server/db";
import { processAvatar } from "@/server/images/image-processing";
import {
  deleteObjects,
  getSignedObjectUrl,
  putObject,
} from "@/server/storage/s3";

/**
 * プロフィール（F-70・F-71）。見るのは誰でも（未ログインでも）。
 * 編集はメールアドレスが未確認でもできる（docs/11 の決定。SNS の操作には当たらない）。
 */

const AVATAR_NOT_FOUND = "アイコンが見つかりませんでした";

/** 一覧などに出す、ユーザーの最小限の情報 */
export type UserSummary = {
  id: string;
  handle: string;
  displayName: string;
  /** アイコンの URL。無ければ null */
  avatarUrl: string | null;
};

/** プロフィール画面（S-40）の上の部分 */
export type Profile = UserSummary & {
  bio: string;
  followingCount: number;
  followerCount: number;
  /** 見ている人自身のプロフィールか */
  isMe: boolean;
  /** 見ている人がフォローしているか（未ログイン・自分なら false） */
  isFollowing: boolean;
};

/** 実績（F-70。他人にも公開する集計値） */
export type ProfileStats = {
  /** 総トレーニング日数（終了済みのワークアウトをした日の数） */
  totalDays: number;
  /** 今月（日本時間）のトレーニング日数 */
  monthDays: number;
};

/** DB の行から UserSummary を作る */
export function toUserSummary(user: {
  id: string;
  handle: string;
  displayName: string;
  avatarKey: string | null;
}): UserSummary {
  return {
    id: user.id,
    handle: user.handle,
    displayName: user.displayName,
    avatarUrl: avatarUrl(user.id, user.avatarKey),
  };
}

/** UserSummary を作るのに要る列（Prisma の select に使う） */
export const USER_SUMMARY_SELECT = {
  id: true,
  handle: true,
  displayName: true,
  avatarKey: true,
} as const;

/** ユーザーID（handle）から内部の ID を引く。いなければ null */
export async function findUserIdByHandle(
  handle: string,
): Promise<string | null> {
  const user = await db.user.findUnique({
    where: { handle },
    select: { id: true },
  });
  return user?.id ?? null;
}

/** ユーザーID（handle、大文字小文字は区別しない）でプロフィールを取る。いなければ null */
export async function getProfile(
  handle: string,
  viewerId: string | null,
): Promise<Profile | null> {
  const user = await db.user.findUnique({
    where: { handle },
    select: {
      ...USER_SUMMARY_SELECT,
      bio: true,
      _count: { select: { following: true, followers: true } },
    },
  });
  if (!user) return null;
  const isMe = viewerId === user.id;
  const isFollowing =
    viewerId !== null && !isMe
      ? (await db.follow.count({
          where: { followerId: viewerId, followeeId: user.id },
        })) > 0
      : false;
  return {
    ...toUserSummary(user),
    bio: user.bio,
    followingCount: user._count.following,
    followerCount: user._count.followers,
    isMe,
    isFollowing,
  };
}

/** 実績。同じ日に何回しても 1 日と数える。記録中のワークアウトは数えない */
export async function getProfileStats(
  userId: string,
  now: Date = new Date(),
): Promise<ProfileStats> {
  const { first, last } = monthRange(monthOf(jstToday(now)));
  const [row] = await db.$queryRaw<{ totalDays: bigint; monthDays: bigint }[]>`
    SELECT
      COUNT(DISTINCT performed_on) AS totalDays,
      COUNT(DISTINCT CASE WHEN performed_on BETWEEN ${first} AND ${last}
        THEN performed_on END) AS monthDays
    FROM workouts
    WHERE user_id = ${userId}
      AND finished_at IS NOT NULL`;
  return {
    totalDays: Number(row?.totalDays ?? 0),
    monthDays: Number(row?.monthDays ?? 0),
  };
}

/** 表示名・自己紹介を変える */
export async function updateProfile(
  userId: string,
  input: ProfileData,
): Promise<void> {
  await db.user.update({
    where: { id: userId },
    data: { displayName: input.displayName, bio: input.bio },
  });
}

/**
 * アイコンを変える：切り抜いて S3 に保存し、ユーザーのアイコンを差し替えてから、古いファイルを消す。
 * DB の更新に失敗したら、新しいファイルを消す（どこからも使われないファイルを残さない）。
 * 新しいアイコンの URL を返す。
 */
export async function uploadAvatar(
  userId: string,
  input: Buffer,
  crop: AvatarCrop,
): Promise<string> {
  const image = await processAvatar(input, crop);
  const key = avatarKey(userId, newId());
  await putObject(key, image.data, "image/webp");

  let oldKey: string | null;
  try {
    const before = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { avatarKey: true },
    });
    oldKey = before.avatarKey;
    await db.user.update({ where: { id: userId }, data: { avatarKey: key } });
  } catch (error) {
    await deleteObjects([key]).catch(() => {});
    throw error;
  }

  if (oldKey && oldKey !== key) {
    // DB はもう新しいアイコンを指しているので、古いファイルを消せなくても成功とする
    await deleteObjects([oldKey]).catch((error) =>
      console.warn("古いアイコンのファイルを消せませんでした", error),
    );
  }
  return avatarUrl(userId, key)!;
}

/** アイコンの期限つき URL（誰でも見られる）。アイコンが無ければ NOT_FOUND */
export async function getAvatarSignedUrl(userId: string): Promise<string> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { avatarKey: true },
  });
  if (!user?.avatarKey) throw new AppError("NOT_FOUND", AVATAR_NOT_FOUND);
  return getSignedObjectUrl(user.avatarKey);
}
