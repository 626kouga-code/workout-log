import "server-only";
import { AppError } from "@/lib/errors";
import type { Settings } from "@/lib/validation/settings";
import { db } from "@/server/db";

/**
 * 設定（S-44）。今は「記録中に画面を消さない」だけ。
 * メールアドレスが未確認でも変えられる（プロフィール編集と同じく、SNS の操作には当たらない）。
 */

export async function getSettings(userId: string): Promise<Settings> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { keepScreenAwake: true },
  });
  if (!user) throw new AppError("NOT_FOUND");
  return { keepScreenAwake: user.keepScreenAwake };
}

export async function updateSettings(
  userId: string,
  input: Settings,
): Promise<void> {
  await db.user.update({
    where: { id: userId },
    data: { keepScreenAwake: input.keepScreenAwake },
  });
}
