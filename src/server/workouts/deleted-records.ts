import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { SyncEntity } from "@/lib/validation/workout-sync";

/**
 * 削除したワークアウト・種目・セットを覚えておく（DeletedRecord、docs/05）。
 * 端末に残っていた古い変更（upsert）が後から届いても、削除したものを復活させないために使う。
 * 同期（sync-service）と、あとからの編集・削除（edit-service）の両方で使う。
 */

type Tx = Prisma.TransactionClient;

/** 消すエンティティの子孫（ワークアウト → 種目 → セット）の一覧 */
export async function listDescendants(
  tx: Tx,
  entity: SyncEntity,
  id: string,
): Promise<{ entity: SyncEntity; id: string }[]> {
  if (entity === "set") return [];
  const workoutExercises =
    entity === "workout"
      ? await tx.workoutExercise.findMany({
          where: { workoutId: id },
          select: { id: true },
        })
      : [];
  const sets = await tx.workoutSet.findMany({
    where: {
      workoutExerciseId: {
        in: entity === "workout" ? workoutExercises.map((we) => we.id) : [id],
      },
    },
    select: { id: true },
  });
  return [
    ...workoutExercises.map((we) => ({
      entity: "workoutExercise" as const,
      id: we.id,
    })),
    ...sets.map((set) => ({ entity: "set" as const, id: set.id })),
  ];
}

/** 削除したことを覚えておく */
export async function remember(
  tx: Tx,
  userId: string,
  records: { entity: SyncEntity; id: string }[],
  deletedAt: Date,
): Promise<void> {
  if (records.length === 0) return;
  await tx.deletedRecord.createMany({
    data: records.map((record) => ({ ...record, userId, deletedAt })),
    skipDuplicates: true,
  });
}
