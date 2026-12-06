import "server-only";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import {
  deleteObjects,
  getSignedObjectUrl,
  putObject,
} from "@/server/storage/s3";
import { processImage } from "./image-processing";

/**
 * 投稿画像（F-51）。1 枚ずつアップロードして一時的な画像 ID を返し、投稿の作成（#22）でその ID を指定する。
 * 投稿に使われないまま 24 時間たった画像は消す（定期実行の仕組みがないので、アップロードのついでに）。
 */

/** 投稿に使われなかった画像を消すまでの時間 */
export const UNUSED_IMAGE_TTL_MS = 24 * 60 * 60 * 1000;
/** 1 回のついでの掃除で消す上限（アップロードの応答を遅くしすぎない） */
export const PURGE_BATCH_SIZE = 50;

const IMAGE_NOT_FOUND = "画像が見つかりませんでした";

export type UploadedImage = { id: string; width: number; height: number };

export type ImageSize = "display" | "thumb";

/** S3 上の場所。ユーザーごと・画像ごとにまとめる（退会のときに消しやすいように） */
export function postImageKeys(userId: string, imageId: string) {
  const base = `post-images/${userId}/${imageId}`;
  return {
    originalKey: `${base}/display.webp`,
    thumbnailKey: `${base}/thumb.webp`,
  };
}

/** 画像を検証・変換して S3 に保存し、まだ投稿に使われていない画像として登録する */
export async function uploadPostImage(
  userId: string,
  input: Buffer,
): Promise<UploadedImage> {
  const { display, thumbnail } = await processImage(input);
  const id = newId();
  const keys = postImageKeys(userId, id);

  await Promise.all([
    putObject(keys.originalKey, display.data, "image/webp"),
    putObject(keys.thumbnailKey, thumbnail.data, "image/webp"),
  ]);
  try {
    await db.postImage.create({
      data: {
        id,
        userId,
        ...keys,
        width: display.width,
        height: display.height,
      },
    });
  } catch (error) {
    // DB に登録できなければ、どこからも参照されない S3 のファイルが残るので消す
    await deleteObjects([keys.originalKey, keys.thumbnailKey]).catch(() => {});
    throw error;
  }
  return { id, width: display.width, height: display.height };
}

/**
 * 投稿に使われないまま 24 時間たった画像を、全ユーザー分から最大 50 件消す（DB と S3）。
 * 範囲で消すと、ほかの処理とデッドロックになりやすいので（#49）、先に主キーを調べてその行だけを消す。
 * ついでの処理なので、失敗しても呼び出し元は成功として扱う（次の機会にまた消せばよい）。
 * 消した件数を返す。
 */
export async function purgeUnusedPostImages(
  now: Date = new Date(),
): Promise<number> {
  try {
    const expired = await db.postImage.findMany({
      where: {
        postId: null,
        createdAt: { lt: new Date(now.getTime() - UNUSED_IMAGE_TTL_MS) },
      },
      orderBy: { createdAt: "asc" },
      take: PURGE_BATCH_SIZE,
      select: { id: true, originalKey: true, thumbnailKey: true },
    });
    if (expired.length === 0) return 0;
    // 先に DB から消す（S3 だけ消えて DB に残ると、画面に壊れた画像が出るため）
    await db.postImage.deleteMany({
      where: { id: { in: expired.map((image) => image.id) }, postId: null },
    });
    await deleteObjects(
      expired.flatMap((image) => [image.originalKey, image.thumbnailKey]),
    );
    return expired.length;
  } catch (error) {
    console.warn("使われなかった投稿画像を消せませんでした", error);
    return 0;
  }
}

/**
 * 画面で見せる画像の、期限つきの URL。
 * 投稿前の画像は本人だけ。投稿済みの画像は投稿と同じく誰でも（未ログインでも）見られる（#22）。
 * それ以外・存在しない画像は、区別せずに NOT_FOUND にする。未ログインなら viewerId は null。
 */
export async function getPostImageUrl(
  viewerId: string | null,
  imageId: string,
  size: ImageSize,
): Promise<string> {
  const image = await db.postImage.findUnique({
    where: { id: imageId },
    select: {
      userId: true,
      postId: true,
      originalKey: true,
      thumbnailKey: true,
    },
  });
  if (!image || (image.postId === null && image.userId !== viewerId)) {
    throw new AppError("NOT_FOUND", IMAGE_NOT_FOUND);
  }
  return getSignedObjectUrl(
    size === "thumb" ? image.thumbnailKey : image.originalKey,
  );
}
