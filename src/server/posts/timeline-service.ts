import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { ExerciseKind } from "@/lib/exercise";
import { toPage, type Page, type PageParams } from "@/lib/pagination";
import {
  buildWorkoutCardSummary,
  type WorkoutCardSummary,
} from "@/lib/workout-card";
import { db } from "@/server/db";
import {
  toUserSummary,
  USER_SUMMARY_SELECT,
  type UserSummary,
} from "@/server/users/profile-service";
import { getReactions, type PostReactions } from "./reaction-service";

/**
 * タイムライン（F-55〜F-57）。
 * - ホーム：自分とフォロー中のユーザーの投稿
 * - 全体：全ユーザーの投稿（ログインしていなくても見られる）
 * 並び順とカーソルは投稿 ID（UUIDv7 ＝作成した時刻の順）の新しい順。20 件ずつ。
 * ワークアウトのカードは簡易版（自己ベストは投稿詳細だけ。判定が重く、一覧の表示が遅くなるため）。
 */

export type TimelineScope = "home" | "explore";

/** タイムラインの 1 件 */
export type TimelinePost = {
  id: string;
  body: string;
  /** ISO 8601 */
  createdAt: string;
  author: UserSummary;
  images: { id: string; width: number; height: number }[];
  /** 添付したワークアウトの簡易カード。添付なしなら null */
  workout: WorkoutCardSummary | null;
  /** いいね数・コメント数・見ている人がいいね済みか（F-60） */
  reactions: PostReactions;
};

/** ホーム：自分とフォロー中のユーザー */
function homeAuthors(userId: string): Prisma.PostWhereInput {
  return {
    OR: [{ userId }, { user: { followers: { some: { followerId: userId } } } }],
  };
}

export async function listHomeTimeline(
  userId: string,
  page: PageParams,
): Promise<Page<TimelinePost>> {
  return listTimeline(homeAuthors(userId), page, userId);
}

/** 全体：全ユーザー。未ログインなら viewerId は null */
export async function listExploreTimeline(
  page: PageParams,
  viewerId: string | null,
): Promise<Page<TimelinePost>> {
  return listTimeline({}, page, viewerId);
}

/** プロフィール（S-40）：その人の投稿。未ログインなら viewerId は null */
export async function listUserPosts(
  userId: string,
  page: PageParams,
  viewerId: string | null,
): Promise<Page<TimelinePost>> {
  return listTimeline({ userId }, page, viewerId);
}

/**
 * 表示中の先頭（sinceId）より新しい投稿の数（F-57）。自分の投稿は数えない（未ログインなら全員分）。
 * ホームはフォロー中のユーザーだけ。
 */
export async function countNewPosts(
  scope: TimelineScope,
  viewerId: string | null,
  sinceId: string,
): Promise<number> {
  const where: Prisma.PostWhereInput = {
    id: { gt: sinceId },
    ...(viewerId && { userId: { not: viewerId } }),
    ...(scope === "home" &&
      viewerId && {
        user: { followers: { some: { followerId: viewerId } } },
      }),
  };
  return db.post.count({ where });
}

async function listTimeline(
  where: Prisma.PostWhereInput,
  { cursor, limit }: PageParams,
  viewerId: string | null,
): Promise<Page<TimelinePost>> {
  const rows = await db.post.findMany({
    where: { ...where, ...(cursor && { id: { lt: cursor } }) },
    orderBy: { id: "desc" },
    take: limit + 1,
    select: {
      id: true,
      body: true,
      createdAt: true,
      workoutId: true,
      user: { select: USER_SUMMARY_SELECT },
      images: {
        orderBy: { sortOrder: "asc" },
        select: { id: true, width: true, height: true },
      },
    },
  });
  const page = toPage(rows, limit, (row) => row.id);
  const [cards, reactions] = await Promise.all([
    loadWorkoutCards(
      page.items.flatMap((row) => (row.workoutId ? [row.workoutId] : [])),
    ),
    getReactions(
      page.items.map((row) => row.id),
      viewerId,
    ),
  ]);
  return {
    nextCursor: page.nextCursor,
    items: page.items.map((row) => ({
      id: row.id,
      body: row.body,
      createdAt: row.createdAt.toISOString(),
      author: toUserSummary(row.user),
      images: row.images,
      workout: row.workoutId ? (cards.get(row.workoutId) ?? null) : null,
      reactions: reactions.get(row.id)!,
    })),
  };
}

/** 1 ページ分のワークアウトのカード（簡易版）を、1 回の問い合わせでまとめて作る（N+1 にしない） */
async function loadWorkoutCards(
  workoutIds: string[],
): Promise<Map<string, WorkoutCardSummary>> {
  if (workoutIds.length === 0) return new Map();
  const workouts = await db.workout.findMany({
    where: { id: { in: workoutIds }, finishedAt: { not: null } },
    select: {
      id: true,
      performedOn: true,
      startedAt: true,
      finishedAt: true,
      exercises: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          exercise: { select: { name: true, kind: true } },
          sets: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            select: {
              weightKg: true,
              reps: true,
              durationSeconds: true,
              distanceM: true,
              completedAt: true,
            },
          },
        },
      },
    },
  });
  return new Map(
    workouts.map((workout) => [
      workout.id,
      buildWorkoutCardSummary({
        id: workout.id,
        performedOn: workout.performedOn.toISOString().slice(0, 10),
        startedAt: workout.startedAt,
        finishedAt: workout.finishedAt!,
        exercises: workout.exercises.map((we) => ({
          name: we.exercise.name,
          kind: we.exercise.kind as ExerciseKind,
          sets: we.sets.map((set) => ({
            weightKg: set.weightKg === null ? null : Number(set.weightKg),
            reps: set.reps,
            durationSeconds: set.durationSeconds,
            distanceM: set.distanceM,
            completed: set.completedAt !== null,
          })),
        })),
      }),
    ]),
  );
}
