import { z } from "zod";
import { isId } from "@/lib/id";

/** 投稿の入力（F-50〜F-52、createPost）。画面とサーバーで同じものを使う */

export const POST_BODY_MAX_LENGTH = 280;
export const POST_IMAGES_MAX = 4;

const idSchema = z.string().refine(isId, "ID の形式が正しくありません");

export const postSchema = z
  .object({
    body: z
      .string()
      .trim()
      .max(
        POST_BODY_MAX_LENGTH,
        `本文は ${POST_BODY_MAX_LENGTH} 文字以内で入力してください`,
      ),
    /** アップロード済みの画像 ID（並べた順に表示する） */
    imageIds: z
      .array(idSchema)
      .max(POST_IMAGES_MAX, `画像は ${POST_IMAGES_MAX} 枚までです`)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "同じ画像が 2 回指定されています",
      )
      .default([]),
    /** 添付する自分の終了済みワークアウト */
    workoutId: idSchema.nullable().default(null),
  })
  // 本文なしで投稿できるのは、画像かワークアウトがあるときだけ（F-50）
  .refine(
    (post) =>
      post.body.length > 0 ||
      post.imageIds.length > 0 ||
      post.workoutId !== null,
    { message: "本文を入力してください", path: ["body"] },
  );

export type PostInput = z.input<typeof postSchema>;
export type PostData = z.output<typeof postSchema>;
