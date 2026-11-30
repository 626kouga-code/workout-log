import "server-only";
import { Prisma } from "@/generated/prisma/client";

/**
 * 書き込みがぶつかった・デッドロックになった（Prisma の P2034）ときだけ、少し待ってやり直す。
 * MySQL はデッドロックを見つけると片方のトランザクションを取り消すだけなので、やり直せば通る。
 * 取り消されたトランザクションの書き込みは残らないため、トランザクション全体を渡せば二重に反映されない。
 */
export async function withDeadlockRetry<T>(
  run: () => Promise<T>,
  {
    attempts = 3,
    wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
  }: { attempts?: number; wait?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (!isWriteConflict(error) || attempt >= attempts) throw error;
      // 同時に取り消された相手と同じ間隔でやり直さないよう、待ち時間を少しずらす
      await wait(20 * 2 ** (attempt - 1) + Math.random() * 20);
    }
  }
}

function isWriteConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2034"
  );
}
