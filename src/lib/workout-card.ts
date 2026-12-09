import type { ExerciseKind } from "@/lib/exercise";
import { formatWeightKg } from "@/lib/format";
import { formatTimer } from "@/lib/timer";
import { durationMinutes, totalVolumeKg } from "@/lib/workout-stats";

/**
 * 投稿に添付したワークアウトのカード（F-52）の、種目ごとのまとめ。
 * 続けて同じ値のセットは「× 3 セット」とまとめる（例「80kg × 8 回 × 3 セット」）。
 * 値が違えば「、」で並べる（例「60kg × 10 回、62.5kg × 8 回」）。完了したセットだけを渡す。
 */

export type CardSet = {
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
};

const km = (meters: number) => `${Number((meters / 1000).toFixed(2))}km`;
const minutes = (seconds: number) => `${Math.round(seconds / 60)}分`;

/** 1 セット分の文字（種別ごとに使う項目が違う） */
export function describeCardSet(kind: ExerciseKind, set: CardSet): string {
  const weight =
    set.weightKg !== null && set.weightKg > 0
      ? formatWeightKg(set.weightKg)
      : null;
  switch (kind) {
    case "WEIGHT":
      return [weight, set.reps !== null ? `${set.reps} 回` : null]
        .filter(Boolean)
        .join(" × ");
    case "BODYWEIGHT":
      // 加重があれば「10kg × 8 回」、なければ「12 回」
      return [weight, set.reps !== null ? `${set.reps} 回` : null]
        .filter(Boolean)
        .join(" × ");
    case "TIMED":
      return [
        weight,
        set.durationSeconds !== null ? formatTimer(set.durationSeconds) : null,
      ]
        .filter(Boolean)
        .join(" × ");
    case "CARDIO":
      return [
        set.distanceM !== null ? km(set.distanceM) : null,
        set.durationSeconds !== null ? minutes(set.durationSeconds) : null,
      ]
        .filter(Boolean)
        .join("・");
  }
}

/** 種目 1 つ分のまとめ。セットがなければ空文字 */
export function summarizeCardSets(kind: ExerciseKind, sets: CardSet[]): string {
  const groups: { text: string; count: number }[] = [];
  for (const set of sets) {
    const text = describeCardSet(kind, set);
    if (!text) continue;
    const last = groups.at(-1);
    if (last && last.text === text) last.count++;
    else groups.push({ text, count: 1 });
  }
  return groups
    .map(({ text, count }) => (count > 1 ? `${text} × ${count} セット` : text))
    .join("、");
}

/** カードの元になるワークアウト（終了済み） */
export type CardWorkout = {
  id: string;
  /** 実施日（日本時間の日付 "YYYY-MM-DD"） */
  performedOn: string;
  startedAt: string | Date;
  finishedAt: string | Date;
  exercises: {
    name: string;
    kind: ExerciseKind;
    sets: (CardSet & { completed: boolean })[];
  }[];
};

/** ワークアウトのカードの簡易版（タイムライン用。自己ベストは投稿詳細だけで出す） */
export type WorkoutCardSummary = {
  id: string;
  performedOn: string;
  durationMinutes: number;
  /** 総ボリューム（完了したセットの 重量 × 回数 の合計、kg） */
  volumeKg: number;
  /** 完了したセットがある種目だけ（記録した順） */
  exercises: { name: string; summary: string }[];
};

/** 完了したセットだけを使って、カードの簡易版を作る */
export function buildWorkoutCardSummary(
  workout: CardWorkout,
): WorkoutCardSummary {
  const exercises = workout.exercises.map((exercise) => ({
    ...exercise,
    sets: exercise.sets.filter((set) => set.completed),
  }));
  const allSets = exercises
    .flatMap((exercise) => exercise.sets)
    .map((set) => ({ ...set, completedAt: workout.finishedAt }));
  return {
    id: workout.id,
    performedOn: workout.performedOn,
    durationMinutes:
      durationMinutes(workout.startedAt, workout.finishedAt) ?? 0,
    volumeKg: totalVolumeKg(allSets),
    exercises: exercises
      .filter((exercise) => exercise.sets.length > 0)
      .map((exercise) => ({
        name: exercise.name,
        summary: summarizeCardSets(exercise.kind, exercise.sets),
      })),
  };
}
