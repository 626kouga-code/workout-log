import type { ExerciseKind } from "@/lib/exercise";

/**
 * 推定 1RM と自己ベストの判定（F-31, F-32, F-33）。
 * 端末（圏外での PR バッジ）とサーバー（同期のときの確定）の両方で使う。
 *
 * 比べる相手は「そのワークアウトより前のワークアウト」の完了済みセットだけ。
 * 呼ぶ側で、比べる相手のセットだけを addSetToBests で畳み込んでから judgeSet に渡す。
 */

/** 自己ベストの種類 */
export type PersonalRecordType =
  "maxWeight" | "estimated1rm" | "reps" | "duration";

export const PERSONAL_RECORD_LABELS: Record<PersonalRecordType, string> = {
  maxWeight: "最大重量",
  estimated1rm: "1RM",
  reps: "回数",
  duration: "時間",
};

/** 推定 1RM を計算に使う回数の上限（13 回以上は使わない） */
export const MAX_REPS_FOR_1RM = 12;

/**
 * 推定 1RM（Epley 式：重量 ×（1 + 回数 ÷ 30））。1 回なら重量そのもの。
 * 13 回以上・重量や回数がないときは計算しない（null）。比べやすいよう小数 2 桁に丸める。
 */
export function estimateOneRepMax(
  weightKg: number | null,
  reps: number | null,
): number | null {
  if (weightKg === null || weightKg <= 0 || reps === null) return null;
  if (reps < 1 || reps > MAX_REPS_FOR_1RM) return null;
  if (reps === 1) return weightKg;
  return Math.round(weightKg * (1 + reps / 30) * 100) / 100;
}

/** 判定に使うセットの項目 */
export type RecordSet = {
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
};

/**
 * 1 つの種目の自己ベスト。JSON（端末の IndexedDB）にそのまま入れられる形にする。
 * 重量ごとの記録は、重量を文字列にしたものをキーにする（加重なしの自重・時間種目は "0"）。
 */
export type PersonalBests = {
  maxWeightKg: number | null;
  estimated1rm: number | null;
  repsByWeight: Record<string, number>;
  durationByWeight: Record<string, number>;
};

export function emptyBests(): PersonalBests {
  return {
    maxWeightKg: null,
    estimated1rm: null,
    repsByWeight: {},
    durationByWeight: {},
  };
}

/** 重量ごとの記録のキー。0 と null（加重なし）は同じに扱う */
export function weightKey(weightKg: number | null): string {
  return String(weightKg ?? 0);
}

/** 種別ごとに、そのセットで数える自己ベストの値（数えないものは null） */
function measure(kind: ExerciseKind, set: RecordSet) {
  switch (kind) {
    case "WEIGHT":
      return {
        maxWeightKg: set.reps !== null && set.reps > 0 ? set.weightKg : null,
        estimated1rm: estimateOneRepMax(set.weightKg, set.reps),
        reps: set.weightKg !== null ? set.reps : null,
        duration: null,
      };
    case "BODYWEIGHT":
      return {
        maxWeightKg: null,
        estimated1rm: null,
        reps: set.reps,
        duration: null,
      };
    case "TIMED":
      return {
        maxWeightKg: null,
        estimated1rm: null,
        reps: null,
        duration: set.durationSeconds,
      };
    case "CARDIO":
      return {
        maxWeightKg: null,
        estimated1rm: null,
        reps: null,
        duration: null,
      };
  }
}

const isPositive = (value: number | null): value is number =>
  value !== null && value > 0;

const max = (current: number | null | undefined, value: number) =>
  current === null || current === undefined ? value : Math.max(current, value);

/** 完了済みのセットを自己ベストに加えた結果を返す（元のオブジェクトは変えない） */
export function addSetToBests(
  bests: PersonalBests,
  kind: ExerciseKind,
  set: RecordSet,
): PersonalBests {
  const m = measure(kind, set);
  const key = weightKey(set.weightKg);
  const next: PersonalBests = {
    maxWeightKg: bests.maxWeightKg,
    estimated1rm: bests.estimated1rm,
    repsByWeight: { ...bests.repsByWeight },
    durationByWeight: { ...bests.durationByWeight },
  };
  if (isPositive(m.maxWeightKg)) {
    next.maxWeightKg = max(next.maxWeightKg, m.maxWeightKg);
  }
  if (isPositive(m.estimated1rm)) {
    next.estimated1rm = max(next.estimated1rm, m.estimated1rm);
  }
  if (isPositive(m.reps)) {
    next.repsByWeight[key] = max(next.repsByWeight[key], m.reps);
  }
  if (isPositive(m.duration)) {
    next.durationByWeight[key] = max(next.durationByWeight[key], m.duration);
  }
  return next;
}

/**
 * 完了したセットが、これまでの自己ベストを更新したか。更新した種類を返す。
 * 比べる相手（同じ種類、重量ごとの記録なら同じ重量）がなければ数えない（初めての記録）。
 * 同じ値は更新としない。
 */
export function judgeSet(
  bests: PersonalBests | undefined,
  kind: ExerciseKind,
  set: RecordSet,
): PersonalRecordType[] {
  if (!bests) return [];
  const m = measure(kind, set);
  const key = weightKey(set.weightKg);
  const beats = (value: number | null, best: number | null | undefined) =>
    isPositive(value) && best !== null && best !== undefined && value > best;

  const types: PersonalRecordType[] = [];
  if (beats(m.maxWeightKg, bests.maxWeightKg)) types.push("maxWeight");
  if (beats(m.estimated1rm, bests.estimated1rm)) types.push("estimated1rm");
  if (beats(m.reps, bests.repsByWeight[key])) types.push("reps");
  if (beats(m.duration, bests.durationByWeight[key])) types.push("duration");
  return types;
}

/** 自己ベストの値と、それを最初に達成した日（日本時間の日付 "YYYY-MM-DD"） */
export type DatedRecord = { value: number; achievedOn: string };

/** 自己ベスト一覧（F-32）で使う、達成日つきの自己ベスト */
export type DatedPersonalBests = {
  maxWeight: DatedRecord | null;
  estimated1rm: DatedRecord | null;
  /** キーは weightKey（重量の文字列。加重なしは "0"） */
  repsByWeight: Record<string, DatedRecord>;
  durationByWeight: Record<string, DatedRecord>;
};

export function emptyDatedBests(): DatedPersonalBests {
  return {
    maxWeight: null,
    estimated1rm: null,
    repsByWeight: {},
    durationByWeight: {},
  };
}

/** 今の記録を上回ったときだけ置き換える（同じ値なら先に達成した日を残す） */
const better = (
  current: DatedRecord | null | undefined,
  value: number,
  achievedOn: string,
): DatedRecord =>
  current === null || current === undefined || value > current.value
    ? { value, achievedOn }
    : current;

/**
 * 完了済みのセットを、達成日つきの自己ベストに加える。
 * 3 年分（2 万セット）を集計しても速いよう、コピーせずに bests そのものを書き換える。
 * 達成日を正しく残すため、セットは古いワークアウトの順に加える。
 */
export function addSetToDatedBests(
  bests: DatedPersonalBests,
  kind: ExerciseKind,
  set: RecordSet,
  achievedOn: string,
): void {
  const m = measure(kind, set);
  const key = weightKey(set.weightKg);
  if (isPositive(m.maxWeightKg)) {
    bests.maxWeight = better(bests.maxWeight, m.maxWeightKg, achievedOn);
  }
  if (isPositive(m.estimated1rm)) {
    bests.estimated1rm = better(bests.estimated1rm, m.estimated1rm, achievedOn);
  }
  if (isPositive(m.reps)) {
    bests.repsByWeight[key] = better(
      bests.repsByWeight[key],
      m.reps,
      achievedOn,
    );
  }
  if (isPositive(m.duration)) {
    bests.durationByWeight[key] = better(
      bests.durationByWeight[key],
      m.duration,
      achievedOn,
    );
  }
}
