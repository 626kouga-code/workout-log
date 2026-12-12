import { z } from "zod";
import { isId } from "@/lib/id";

/** コメント・返信の入力（F-61・F-62、createComment）。画面とサーバーで同じものを使う */

export const COMMENT_BODY_MAX_LENGTH = 280;

const idSchema = z.string().refine(isId, "ID の形式が正しくありません");

export const commentSchema = z.object({
  postId: idSchema,
  body: z
    .string()
    .trim()
    .min(1, "コメントを入力してください")
    .max(
      COMMENT_BODY_MAX_LENGTH,
      `コメントは ${COMMENT_BODY_MAX_LENGTH} 文字以内で入力してください`,
    ),
  /** 返信のとき、返信先のコメント（返信への返信なら、その返信） */
  parentId: idSchema.nullable().default(null),
});

export type CommentInput = z.input<typeof commentSchema>;
export type CommentData = z.output<typeof commentSchema>;
