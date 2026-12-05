import type { ExerciseKind } from "@/lib/exercise";
import { estimateOneRepMax } from "@/lib/personal-records";

/**
 * 種目別グラフ（F-30）。完了したセットを実施日ごとにまとめ、グラフの 1 点にする。
 * 種別ごとに使う項目が違う（ユーザーの決定。重量種目以外もグラフを見られるようにする）：
 * - 重量：最大重量・推定 1RM・総ボリューム
 * - 自重：最大回数・合計回数
 * - 時間：最長時間・合計時間
 * - 有酸素：距離・時間（どちらも合計）
 * 使わない項目は null。
 */

/** 集計に使うセット（終了済みのワークアウトの、完了したセットだけを渡す） */
export type ProgressSet = {
  /** 実施日（日本時間の日付 "YYYY-MM-DD"） */
  performedOn: string;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  distanceM: number | null;
};

/** グラフの 1 点（1 日分） */
export type ProgressPoint = {
  date: string;
  maxWeightKg: number | null;
  estimated1rm: number | null;
  volumeKg: number | null;
  maxReps: number | null;
  totalReps: number | null;
  maxDurationSeconds: number | null;
  totalDurationSeconds: number | null;
  distanceM: number | null;
};

const positive = (value: number | null): value is number =>
  value !== null && value > 0;

const maxOf = (current: number | null, value: number) =>
  current === null ? value : Math.max(current, value);

const sumOf = (current: number | null, value: number) => (current ?? 0) + value;

function emptyPoint(date: string): ProgressPoint {
  return {
    date,
    maxWeightKg: null,
    estimated1rm: null,
    volumeKg: null,
    maxReps: null,
    totalReps: null,
    maxDurationSeconds: null,
    totalDurationSeconds: null,
    distanceM: null,
  };
}

/** セットを実施日ごとにまとめる（古い日から順）。数える値が 1 つもない日は点にしない */
export function summarizeProgress(
  kind: ExerciseKind,
  sets: ProgressSet[],
): ProgressPoint[] {
  const byDate = new Map<string, ProgressPoint>();
  for (const set of sets) {
    const point = byDate.get(set.performedOn) ?? emptyPoint(set.performedOn);
    addSet(point, kind, set);
    byDate.set(set.performedOn, point);
  }
  return [...byDate.values()]
    .filter((point) =>
      Object.entries(point).some(([key, value]) => key !== "date" && value),
    )
    .map(roundPoint)
    .sort((a, b) => a.date.localeCompare(b.date));
}

function addSet(point: ProgressPoint, kind: ExerciseKind, set: ProgressSet) {
  switch (kind) {
    case "WEIGHT": {
      if (!positive(set.weightKg) || !positive(set.reps)) return;
      point.maxWeightKg = maxOf(point.maxWeightKg, set.weightKg);
      const oneRm = estimateOneRepMax(set.weightKg, set.reps);
      if (oneRm !== null) point.estimated1rm = maxOf(point.estimated1rm, oneRm);
      point.volumeKg = sumOf(point.volumeKg, set.weightKg * set.reps);
      return;
    }
    case "BODYWEIGHT":
      if (!positive(set.reps)) return;
      point.maxReps = maxOf(point.maxReps, set.reps);
      point.totalReps = sumOf(point.totalReps, set.reps);
      return;
    case "TIMED":
      if (!positive(set.durationSeconds)) return;
      point.maxDurationSeconds = maxOf(
        point.maxDurationSeconds,
        set.durationSeconds,
      );
      point.totalDurationSeconds = sumOf(
        point.totalDurationSeconds,
        set.durationSeconds,
      );
      return;
    case "CARDIO":
      if (positive(set.distanceM)) {
        point.distanceM = sumOf(point.distanceM, set.distanceM);
      }
      if (positive(set.durationSeconds)) {
        point.totalDurationSeconds = sumOf(
          point.totalDurationSeconds,
          set.durationSeconds,
        );
      }
      return;
  }
}

/** 0.25kg 刻み × 回数の足し算で出る小数の誤差を丸める */
function roundPoint(point: ProgressPoint): ProgressPoint {
  return {
    ...point,
    volumeKg:
      point.volumeKg === null ? null : Math.round(point.volumeKg * 100) / 100,
  };
}
