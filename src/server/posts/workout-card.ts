import "server-only";
import { AppError } from "@/lib/errors";
import {
  PERSONAL_RECORD_LABELS,
  type PersonalRecordType,
} from "@/lib/personal-records";
import { summarizeCardSets } from "@/lib/workout-card";
import {
  completedSets,
  durationMinutes,
  totalVolumeKg,
} from "@/lib/workout-stats";
import { getWorkoutDetail } from "@/server/workouts/edit-service";
import { judgePersonalRecords } from "@/server/workouts/personal-records";

/** 投稿に添付したワークアウトのカード（F-52） */
export type WorkoutCard = {
  id: string;
  /** 実施日（日本時間の日付 "YYYY-MM-DD"） */
  performedOn: string;
  durationMinutes: number;
  volumeKg: number;
  /** 完了したセットがある種目だけ（記録した順） */
  exercises: { name: string; summary: string }[];
  /** そのワークアウトで更新した自己ベスト（種目ごと） */
  personalRecords: { exerciseName: string; types: PersonalRecordType[] }[];
};

/**
 * ワークアウトのカード。投稿者（owner）の終了済みワークアウトでなければ null
 * （投稿のあとに記録中へ戻ることはないが、念のため）。
 */
export async function getWorkoutCard(
  ownerId: string,
  workoutId: string,
): Promise<WorkoutCard | null> {
  let detail;
  try {
    detail = await getWorkoutDetail(ownerId, workoutId);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") return null;
    throw error;
  }

  const exercises = detail.exercises.map((exercise) => ({
    ...exercise,
    sets: completedSets(
      exercise.sets.map((set) => ({
        ...set,
        completedAt: set.completed ? detail.finishedAt : null,
      })),
    ),
  }));
  const allSets = exercises.flatMap((exercise) => exercise.sets);
  const records = await judgePersonalRecords(
    ownerId,
    allSets.map((set) => set.id),
  );

  return {
    id: detail.id,
    performedOn: detail.performedOn,
    durationMinutes: durationMinutes(detail.startedAt, detail.finishedAt) ?? 0,
    volumeKg: totalVolumeKg(allSets),
    exercises: exercises
      .filter((exercise) => exercise.sets.length > 0)
      .map((exercise) => ({
        name: exercise.name,
        summary: summarizeCardSets(exercise.kind, exercise.sets),
      })),
    personalRecords: exercises.flatMap((exercise) => {
      const types = new Set(
        records
          .filter((r) => r.workoutExerciseId === exercise.id)
          .flatMap((r) => r.types),
      );
      // 種類の並びは表示名の定義順（最大重量・1RM・回数・時間）
      const ordered = (
        Object.keys(PERSONAL_RECORD_LABELS) as PersonalRecordType[]
      ).filter((type) => types.has(type));
      return ordered.length > 0
        ? [{ exerciseName: exercise.name, types: ordered }]
        : [];
    }),
  };
}
