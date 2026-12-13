"use server";

import { refresh } from "next/cache";
import {
  fail,
  fromError,
  fromZodError,
  ok,
  type ActionResult,
} from "@/lib/action-result";
import {
  deleteAccountSchema,
  type DeleteAccountInput,
} from "@/lib/validation/account";
import { HANDLE_PATTERN } from "@/lib/validation/auth";
import { profileSchema, type ProfileInput } from "@/lib/validation/profile";
import { settingsSchema, type Settings } from "@/lib/validation/settings";
import { getCurrentUser } from "@/server/auth/session";
import { deleteAccount } from "./account-service";
import { follow, unfollow, type FollowState } from "./follow-service";
import { updateProfile } from "./profile-service";
import { updateSettings } from "./settings-service";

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

/**
 * 設定を変える（S-44、updateSettings）。画面はスイッチをその場で切り替えるので取り直さない。
 * 記録画面は圏外でも使うため、画面側で端末（localStorage）の写しも書き換える。
 */
export async function updateSettingsAction(
  input: Settings,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await updateSettings(user.id, parsed.data);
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

/**
 * 退会（F-06）。パスワードを確かめて、アカウントと本人のデータを消す。
 * 端末に保存した記録（IndexedDB）は画面側で消してからトップへ移るので、ここでは移動しない。
 *
 * Cookie はここでは消さない。Server Action で Cookie を変えると、Next.js が今の画面（退会画面）を
 * 作り直し、ログインが必要な画面の枠（requireUser）がログイン画面へ移してしまう
 * （画面側が端末のデータを消して全体タイムラインへ移るより先に）。
 * セッションの行は外部キーで消えているので、残った Cookie は期限切れと同じ扱いになり、
 * 次にログインしたときに上書きされる。
 */
export async function deleteAccountAction(
  input: DeleteAccountInput,
): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  const parsed = deleteAccountSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await deleteAccount(user.id, parsed.data.password);
  } catch (error) {
    return fromError(error);
  }
  return ok();
}
