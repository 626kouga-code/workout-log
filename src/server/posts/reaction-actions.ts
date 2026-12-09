"use server";

import { refresh } from "next/cache";
import {
  fail,
  fromError,
  fromZodError,
  ok,
  type ActionResult,
} from "@/lib/action-result";
import { isId } from "@/lib/id";
import { commentSchema, type CommentInput } from "@/lib/validation/comment";
import { getCurrentUser } from "@/server/auth/session";
import {
  createComment,
  deleteComment,
  likePost,
  unlikePost,
  type LikeState,
} from "./reaction-service";

/**
 * いいね・コメント（F-60〜F-63）。ログインとメールアドレスの確認が必要（サービス関数の中で確かめる）。
 * いいねは画面の数をその場で直すので取り直さない。コメントは画面ごと取り直す（refresh）。
 */

async function runLike(
  postId: string,
  action: typeof likePost,
): Promise<ActionResult<LikeState>> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  if (!isId(postId)) return fail("NOT_FOUND");
  try {
    return ok(await action(user, postId));
  } catch (error) {
    return fromError(error);
  }
}

export async function likePostAction(
  postId: string,
): Promise<ActionResult<LikeState>> {
  return runLike(postId, likePost);
}

export async function unlikePostAction(
  postId: string,
): Promise<ActionResult<LikeState>> {
  return runLike(postId, unlikePost);
}

export async function createCommentAction(
  input: CommentInput,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  const parsed = commentSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await createComment(user, parsed.data);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}

export async function deleteCommentAction(
  commentId: string,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  if (!isId(commentId)) return fail("NOT_FOUND");
  try {
    await deleteComment(user.id, commentId);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}
