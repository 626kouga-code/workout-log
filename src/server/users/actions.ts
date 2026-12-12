"use server";

import { refresh } from "next/cache";
import {
  fail,
  fromError,
  fromZodError,
  ok,
  type ActionResult,
} from "@/lib/action-result";
import { HANDLE_PATTERN } from "@/lib/validation/auth";
import { profileSchema, type ProfileInput } from "@/lib/validation/profile";
import { getCurrentUser } from "@/server/auth/session";
import { follow, unfollow, type FollowState } from "./follow-service";
import { updateProfile } from "./profile-service";

/**
 * プロフィール編集（F-71）とフォロー・解除（F-72）。ログインが必要。
 * フォローはメールアドレスの確認も必要（サービス関数の中で確かめる）。
 * フォローは画面の数をその場で直すので取り直さない。
 */

export async function updateProfileAction(
  input: ProfileInput,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await updateProfile(user.id, parsed.data);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}

async function runFollow(
  handle: string,
  action: typeof follow,
): Promise<ActionResult<FollowState>> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  if (!HANDLE_PATTERN.test(handle)) return fail("NOT_FOUND");
  try {
    return ok(await action(user, handle));
  } catch (error) {
    return fromError(error);
  }
}

export async function followAction(
  handle: string,
): Promise<ActionResult<FollowState>> {
  return runFollow(handle, follow);
}

export async function unfollowAction(
  handle: string,
): Promise<ActionResult<FollowState>> {
  return runFollow(handle, unfollow);
}
