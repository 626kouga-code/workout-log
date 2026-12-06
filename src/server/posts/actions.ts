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
import { postSchema, type PostInput } from "@/lib/validation/post";
import { getCurrentUser } from "@/server/auth/session";
import { createPost, deletePost } from "./post-service";

/**
 * 投稿の作成・削除（F-50〜F-53）。本人のデータだけを扱い（サービス関数の中で確かめる）、
 * 作成にはメールアドレスの確認が必要（EMAIL_NOT_VERIFIED）。
 */

export async function createPostAction(
  input: PostInput,
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  const parsed = postSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const id = await createPost(user, parsed.data);
    return ok({ id });
  } catch (error) {
    return fromError(error);
  }
}

export async function deletePostAction(postId: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  if (!isId(postId)) return fail("NOT_FOUND");
  try {
    await deletePost(user.id, postId);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}
