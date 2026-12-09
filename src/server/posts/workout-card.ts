import "server-only";
import { AppError } from "@/lib/errors";
import {
  PERSONAL_RECORD_LABELS,
  type PersonalRecordType,
} from "@/lib/personal-records";
import {
  buildWorkoutCardSummary,
  type WorkoutCardSummary,
} from "@/lib/workout-card";
import { getWorkoutDetail } from "@/server/workouts/edit-service";
import { judgePersonalRecords } from "@/server/workouts/personal-records";

/**
 * 投稿詳細に出すワークアウトのカード（F-52）。簡易版（タイムライン用）に、
 * そのワークアウトで更新した自己ベストを足したもの。
 */
export type WorkoutCard = WorkoutCardSummary & {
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

  const completedSetIds = detail.exercises.flatMap((exercise) =>
    exercise.sets.filter((set) => set.completed).map((set) => set.id),
  );
  const records = await judgePersonalRecords(ownerId, completedSetIds);

  return {
    ...buildWorkoutCardSummary(detail),
    personalRecords: detail.exercises.flatMap((exercise) => {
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
