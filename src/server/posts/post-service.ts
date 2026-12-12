import "server-only";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import type { PostData } from "@/lib/validation/post";
import { assertEmailVerified } from "@/server/auth/email-verification";
import { db } from "@/server/db";
import { deleteObjects } from "@/server/storage/s3";
import {
  toUserSummary,
  USER_SUMMARY_SELECT,
  type UserSummary,
} from "@/server/users/profile-service";
import {
  getReactions,
  listComments,
  type CommentThread,
  type PostReactions,
} from "./reaction-service";
import { getWorkoutCard, type WorkoutCard } from "./workout-card";

/**
 * 投稿（F-50〜F-54）。投稿は誰でも見られる（投稿詳細・全体タイムラインはログイン不要）。
 * 作成・削除は本人だけ。作成にはメールアドレスの確認が必要（F-02）。
 */

const POST_NOT_FOUND = "投稿が見つかりませんでした";
const IMAGE_UNAVAILABLE =
  "使えない画像が含まれています。画像を選び直してください";
const WORKOUT_UNAVAILABLE = "添付できるのは、自分の終了済みのワークアウトです";

/** 投稿詳細（S-06） */
export type PostDetail = {
  id: string;
  body: string;
  /** ISO 8601 */
  createdAt: string;
  author: UserSummary;
  images: { id: string; width: number; height: number }[];
  /** 添付したワークアウト。添付なし・ワークアウトが消えたら null */
  workout: WorkoutCard | null;
  /** 見ている人の投稿か（削除ボタンを出す） */
  isMine: boolean;
  /** いいね数・コメント数・見ている人がいいね済みか（F-60） */
  reactions: PostReactions;
  /** コメントと返信（F-61〜F-63） */
  comments: CommentThread[];
};

/** 添付できるワークアウトの選択肢 */
export type PostableWorkout = {
  id: string;
  performedOn: string;
  exerciseNames: string[];
};

/** 投稿する。成功したら投稿の ID を返す */
export async function createPost(
  user: { id: string; emailVerified: boolean },
  input: PostData,
): Promise<string> {
  assertEmailVerified(user);

  if (input.workoutId) {
    const workout = await db.workout.findFirst({
      where: {
        id: input.workoutId,
        userId: user.id,
        finishedAt: { not: null },
      },
      select: { id: true },
    });
    if (!workout) {
      throw new AppError("VALIDATION_ERROR", WORKOUT_UNAVAILABLE, {
        workoutId: [WORKOUT_UNAVAILABLE],
      });
    }
  }

  const id = newId();
  await db.$transaction(async (tx) => {
    await tx.post.create({
      data: {
        id,
        userId: user.id,
        body: input.body,
        workoutId: input.workoutId,
      },
    });
    // 本人の・まだ投稿に使われていない画像だけを、この投稿に付ける（並び順は指定どおり）。
    // 1 枚ずつ条件つきで更新し、1 枚でも付けられなければ投稿ごと取り消す
    for (const [sortOrder, imageId] of input.imageIds.entries()) {
      const { count } = await tx.postImage.updateMany({
        where: { id: imageId, userId: user.id, postId: null },
        data: { postId: id, sortOrder },
      });
      if (count === 0) {
        throw new AppError("VALIDATION_ERROR", IMAGE_UNAVAILABLE, {
          imageIds: [IMAGE_UNAVAILABLE],
        });
      }
    }
  });
  return id;
}

/**
 * 自分の投稿を削除する。他人の投稿・存在しない投稿は NOT_FOUND。
 * 画像の行は投稿と一緒に消え（外部キーの CASCADE）、S3 のファイルはそのあとに消す。
 * 添付したワークアウトは消さない。いいね・コメント（#24）も外部キーで一緒に消す。
 */
export async function deletePost(
  userId: string,
  postId: string,
): Promise<void> {
  const images = await db.postImage.findMany({
    where: { postId, post: { userId } },
    select: { originalKey: true, thumbnailKey: true },
  });
  const { count } = await db.post.deleteMany({ where: { id: postId, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", POST_NOT_FOUND);

  if (images.length > 0) {
    // DB から消えていれば画面には出ないので、S3 の削除に失敗しても投稿の削除は成功とする
    await deleteObjects(
      images.flatMap((image) => [image.originalKey, image.thumbnailKey]),
    ).catch((error) =>
      console.warn("投稿画像のファイルを消せませんでした", error),
    );
  }
}

/** 投稿詳細。存在しなければ NOT_FOUND。見ている人が未ログインなら viewerId は null */
export async function getPostDetail(
  postId: string,
  viewerId: string | null,
): Promise<PostDetail> {
  const post = await db.post.findUnique({
    where: { id: postId },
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
  if (!post) throw new AppError("NOT_FOUND", POST_NOT_FOUND);

  return {
    id: post.id,
    body: post.body,
    createdAt: post.createdAt.toISOString(),
    author: toUserSummary(post.user),
    images: post.images,
    workout: post.workoutId
      ? await getWorkoutCard(post.user.id, post.workoutId)
      : null,
    isMine: viewerId === post.user.id,
    reactions: (await getReactions([post.id], viewerId)).get(post.id)!,
    comments: await listComments(post.id, viewerId),
  };
}

/** 添付できるワークアウト（本人の終了済み、新しい順に 20 件） */
export async function listPostableWorkouts(
  userId: string,
): Promise<PostableWorkout[]> {
  const rows = await db.workout.findMany({
    where: { userId, finishedAt: { not: null } },
    orderBy: { startedAt: "desc" },
    take: 20,
    select: {
      id: true,
      performedOn: true,
      exercises: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: { exercise: { select: { name: true } } },
      },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    performedOn: row.performedOn.toISOString().slice(0, 10),
    exerciseNames: row.exercises.map((we) => we.exercise.name),
  }));
}
