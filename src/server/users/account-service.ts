import "server-only";
import { AppError } from "@/lib/errors";
import { verifyPassword } from "@/server/auth/password";
import { db } from "@/server/db";
import { withDeadlockRetry } from "@/server/db-retry";
import {
  purgeStorageDeletions,
  recordStorageDeletions,
} from "@/server/storage/storage-deletions";

export const WRONG_PASSWORD = "パスワードが違います";

/**
 * 退会（F-06）。パスワードを確かめてから、アカウントと本人のデータをすべて消す。
 * - DB は 1 トランザクションで消す。ほとんどは users を消せば外部キー（Cascade）で一緒に消える
 * - 例外：ほかの人の返信が付いた最上位のコメントは、本文を消して書き手を NULL にして残す（「削除されたユーザー」）
 * - S3 の画像（投稿画像・アイコン）は、消すファイルを同じトランザクションで控え、コミットのあとで消す。
 *   消せなかった分は控えが残り、画像のアップロードのついでに消し直す（purgeStorageDeletions）
 * users の行ごと消すので、同じメールアドレス・ユーザーIDで登録し直せる。
 */
export async function deleteAccount(
  userId: string,
  password: string,
  now: Date = new Date(),
): Promise<void> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user) throw new AppError("UNAUTHORIZED");
  if (!(await verifyPassword(password, user.passwordHash))) {
    throw new AppError("VALIDATION_ERROR", WRONG_PASSWORD, {
      password: [WRONG_PASSWORD],
    });
  }

  const keys = await withDeadlockRetry(() =>
    db.$transaction(async (tx) => {
      // 消す S3 のファイル（投稿済み・投稿前の画像と、アイコン）
      const [images, account] = await Promise.all([
        tx.postImage.findMany({
          where: { userId },
          select: { originalKey: true, thumbnailKey: true },
        }),
        tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: { avatarKey: true },
        }),
      ]);
      const keys = [
        ...images.flatMap((image) => [image.originalKey, image.thumbnailKey]),
        ...(account.avatarKey ? [account.avatarKey] : []),
      ];
      await recordStorageDeletions(tx, keys);

      // ほかの人の返信が付いた最上位のコメントは、本文を消して「削除されたユーザー」として残す
      const kept = await tx.comment.findMany({
        where: {
          userId,
          parentId: null,
          replies: {
            some: { OR: [{ userId: null }, { userId: { not: userId } }] },
          },
        },
        select: { id: true },
      });
      const keptIds = kept.map((comment) => comment.id);
      if (keptIds.length > 0) {
        await tx.comment.updateMany({
          where: { id: { in: keptIds } },
          data: { body: "", deletedAt: now, userId: null },
        });
        // 行は残るので、そのコメントへの通知は自分で消す
        await tx.notification.deleteMany({
          where: { commentId: { in: keptIds } },
        });
      }

      // 残りの本人のコメントは行ごと消す。本人の返信がなくなって空になった、論理削除済みの親も消す
      const replies = await tx.comment.findMany({
        where: { userId, parentId: { not: null } },
        select: { parentId: true },
      });
      await tx.comment.deleteMany({ where: { userId } });
      const parentIds = [
        ...new Set(replies.flatMap((reply) => reply.parentId ?? [])),
      ];
      if (parentIds.length > 0) {
        await tx.comment.deleteMany({
          where: {
            id: { in: parentIds },
            deletedAt: { not: null },
            replies: { none: {} },
          },
        });
      }

      // 記録・メニューは自分の種目を「削除を拒否」で参照しているので、先に消す
      await tx.workout.deleteMany({ where: { userId } });
      await tx.routine.deleteMany({ where: { userId } });
      // 残り（セッション・種目・投稿・画像の行・いいね・フォロー・通知・体重など）は外部キーで消える
      await tx.user.delete({ where: { id: userId } });
      return keys;
    }),
  );

  await purgeStorageDeletions(keys);
}
