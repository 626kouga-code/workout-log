import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { deleteObjects } from "./s3";

/** 消し残しの再挑戦で、1 回に扱う件数 */
export const STORAGE_PURGE_BATCH_SIZE = 50;

type Tx = Prisma.TransactionClient;

/**
 * S3 で消すファイルを控える（退会 F-06）。DB の削除と同じトランザクションの中で呼ぶ。
 * コミットのあとで purgeStorageDeletions に同じキーを渡して消す。
 */
export async function recordStorageDeletions(
  tx: Tx,
  keys: string[],
): Promise<void> {
  if (keys.length === 0) return;
  await tx.storageDeletion.createMany({
    data: keys.map((key) => ({ key })),
    skipDuplicates: true,
  });
}

/**
 * 控えたファイルを S3 から消し、消せたものの控えを消す。
 * keys を省くと、消し残し（古い順に 50 件）をやり直す。画像のアップロードのあとに after() で呼ぶ
 * （定期実行の仕組みがないため、ついでに）。
 * ついでの処理なので、失敗しても例外にせず控えを残す（次の機会にまた消す）。消した件数を返す。
 */
export async function purgeStorageDeletions(keys?: string[]): Promise<number> {
  try {
    const targets =
      keys ??
      (
        await db.storageDeletion.findMany({
          orderBy: { createdAt: "asc" },
          take: STORAGE_PURGE_BATCH_SIZE,
          select: { key: true },
        })
      ).map((row) => row.key);
    if (targets.length === 0) return 0;
    await deleteObjects(targets);
    await db.storageDeletion.deleteMany({ where: { key: { in: targets } } });
    return targets.length;
  } catch (error) {
    console.warn(
      "S3 のファイルを消せませんでした（あとでやり直します）",
      error,
    );
    return 0;
  }
}
