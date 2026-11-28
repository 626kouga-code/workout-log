import {
  completedSets,
  durationMinutes,
  totalVolumeKg,
} from "@/lib/workout-stats";
import type { LocalSet, LocalWorkout } from "./local-db";

export type WorkoutSummary = {
  /** 総ボリューム（完了したセットの 重量 × 回数 の合計、kg） */
  volumeKg: number;
  /** 所要時間（分）。記録中なら null */
  durationMinutes: number | null;
  exerciseCount: number;
  /** 完了したセットの数 */
  completedSetCount: number;
};

/** ワークアウト完了画面（S-12）に出す集計 */
export function summarizeWorkout(
  workout: LocalWorkout,
  exerciseCount: number,
  sets: LocalSet[],
): WorkoutSummary {
  return {
    volumeKg: totalVolumeKg(sets),
    durationMinutes: durationMinutes(workout.startedAt, workout.finishedAt),
    exerciseCount,
    completedSetCount: completedSets(sets).length,
  };
}
