import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { monthRange } from "@/lib/calendar";
import { toPage, type Page, type PageParams } from "@/lib/pagination";
import type { HistoryFilter } from "@/lib/validation/workout-history";
import {
  completedSets,
  durationMinutes,
  totalVolumeKg,
} from "@/lib/workout-stats";
import { db } from "@/server/db";

/** 履歴リスト（F-15）の 1 件 */
export type HistoryItem = {
  id: string;
  /** 実施日（日本時間の日付 "YYYY-MM-DD"） */
  performedOn: string;
  /** ISO 8601 */
  startedAt: string;
  /** 所要時間（分） */
  durationMinutes: number;
  /** 種目名（記録した順） */
  exerciseNames: string[];
  /** 完了したセットの数 */
  completedSetCount: number;
  /** 総ボリューム（kg） */
  volumeKg: number;
};

const toDateOnly = (date: string) => new Date(`${date}T00:00:00.000Z`);

/**
 * 自分の終了済みワークアウトを新しい順に 1 ページ分返す。
 * 並び順とカーソルは ID（UUIDv7 ＝ 開始した時刻の順）。記録中のものは含めない。
 * 種目・部位で絞り込むと、その種目（部位の種目）を 1 つでも含むワークアウトだけになる。
 */
export async function listWorkoutHistory(
  userId: string,
  { cursor, limit }: PageParams,
  filter: HistoryFilter = {},
): Promise<Page<HistoryItem>> {
  const exerciseConditions: Prisma.WorkoutWhereInput[] = [];
  if (filter.exerciseId) {
    exerciseConditions.push({
      exercises: { some: { exerciseId: filter.exerciseId } },
    });
  }
  if (filter.bodyPart) {
    exerciseConditions.push({
      exercises: { some: { exercise: { bodyPart: filter.bodyPart } } },
    });
  }

  const rows = await db.workout.findMany({
    where: {
      userId,
      finishedAt: { not: null },
      ...(cursor ? { id: { lt: cursor } } : {}),
      AND: exerciseConditions,
    },
    orderBy: { id: "desc" },
    take: limit + 1,
    select: {
      id: true,
      performedOn: true,
      startedAt: true,
      finishedAt: true,
      exercises: {
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        select: {
          exercise: { select: { name: true } },
          sets: {
            select: { weightKg: true, reps: true, completedAt: true },
          },
        },
      },
    },
  });

  return toPage(
    rows.map((row): HistoryItem => {
      const sets = row.exercises.flatMap((we) =>
        we.sets.map((set) => ({
          weightKg: set.weightKg === null ? null : Number(set.weightKg),
          reps: set.reps,
          completedAt: set.completedAt,
        })),
      );
      return {
        id: row.id,
        performedOn: row.performedOn.toISOString().slice(0, 10),
        startedAt: row.startedAt.toISOString(),
        durationMinutes: durationMinutes(row.startedAt, row.finishedAt) ?? 0,
        exerciseNames: row.exercises.map((we) => we.exercise.name),
        completedSetCount: completedSets(sets).length,
        volumeKg: totalVolumeKg(sets),
      };
    }),
    limit,
    (item) => item.id,
  );
}

/**
 * その月に、自分が終了済みのワークアウトをした日 "YYYY-MM-DD" の一覧（古い順・重複なし）。
 * カレンダーの印に使う。実施日は日本時間の日付で保存しているので、そのまま比べる。
 */
export async function listWorkoutDays(
  userId: string,
  month: string,
): Promise<string[]> {
  const { first, last } = monthRange(month);
  const rows = await db.workout.findMany({
    where: {
      userId,
      finishedAt: { not: null },
      performedOn: { gte: toDateOnly(first), lte: toDateOnly(last) },
    },
    distinct: ["performedOn"],
    orderBy: { performedOn: "asc" },
    select: { performedOn: true },
  });
  return rows.map((row) => row.performedOn.toISOString().slice(0, 10));
}
