import { addDaysToDate } from "@/lib/date";
import type { BodyPart, ExerciseKind } from "@/lib/exercise";

/**
 * 記録にもとづく提案（F-35〜F-37、#45）。AI は使わず、決まった計算で出す
 * （料金がかからない・圏外でも動く・同じ記録なら同じ結果になる）。どれも目安で、画面にもそう書く。
 */

/** 次の目標重量で増やす重さ */
export const WEIGHT_STEP_KG = 2.5;

/** 偏りを知らせる部位（ユーザーの決定：主要 5 部位。腹・全身・有酸素は知らせない） */
export const FOCUS_BODY_PARTS = [
  "CHEST",
  "BACK",
  "LEGS",
  "SHOULDERS",
  "ARMS",
] as const satisfies readonly BodyPart[];

/** 偏りを見る日数（ユーザーの決定：「今週」ではなく、今日を含む過去 7 日間） */
export const RECENT_DAYS = 7;

/** 過去 7 日間の最初の日（今日を含めて 7 日。日本時間の日付） */
export function recentWindowStart(today: string): string {
  return addDaysToDate(today, -(RECENT_DAYS - 1));
}

/** 主要 5 部位のうち、鍛えた部位に入っていないもの（表示順） */
export function untrainedBodyParts(trained: Iterable<BodyPart>): BodyPart[] {
  const done = new Set(trained);
  return FOCUS_BODY_PARTS.filter((part) => !done.has(part));
}

// ---- 次の目標重量（F-36） ----

/** 前回の記録の 1 セット */
export type PreviousSet = {
  weightKg: number | null;
  reps: number | null;
  /** 完了にしたか（古い端末のデータでは無いことがあり、そのときは未完了と同じに扱う） */
  completed?: boolean;
};

export type NextWeightSuggestion = {
  weightKg: number;
  /** 前回の目標を達成して、重量を上げる提案か */
  increased: boolean;
};

/**
 * 次の目標重量。重量種目だけ。前回いちばん重かった重量を基準にする。
 * - メニューの目標回数があるとき：その重量のセットがすべて完了で、どれも目標回数以上なら +2.5kg
 * - ないとき：前回のセットがすべて完了していれば +2.5kg
 * そうでなければ同じ重量。前回の記録に重量がなければ提案しない（null）。
 */
export function suggestNextWeight(
  kind: ExerciseKind,
  previousSets: PreviousSet[],
  targetReps: number | null,
): NextWeightSuggestion | null {
  if (kind !== "WEIGHT") return null;
  const weights = previousSets
    .map((set) => set.weightKg)
    .filter((w): w is number => w !== null && w > 0);
  if (weights.length === 0) return null;
  const top = Math.max(...weights);

  const achieved =
    targetReps !== null
      ? previousSets
          .filter((set) => set.weightKg === top)
          .every(
            (set) =>
              set.completed === true &&
              set.reps !== null &&
              set.reps >= targetReps,
          )
      : previousSets.every((set) => set.completed === true);

  return achieved
    ? { weightKg: top + WEIGHT_STEP_KG, increased: true }
    : { weightKg: top, increased: false };
}

/**
 * メニューの中の、その種目の目標回数。メニューが複数あって回数が違うときは、いちばん少ない回数
 * （どれか 1 つのメニューの目標をこなせていれば達成とみなす）。どのメニューにもなければ null。
 */
export function targetRepsFor(
  exerciseId: string,
  routines: {
    items: { exercise: { id: string }; targetReps: number | null }[];
  }[],
): number | null {
  const reps = routines
    .flatMap((routine) => routine.items)
    .filter((item) => item.exercise.id === exerciseId)
    .map((item) => item.targetReps)
    .filter((r): r is number => r !== null);
  return reps.length === 0 ? null : Math.min(...reps);
}

// ---- メニューの提案（F-37） ----

export type RoutineRecommendation = {
  routineId: string;
  /** そのメニューで鍛えられる、最近やっていない部位（表示順） */
  bodyParts: BodyPart[];
};

/**
 * 最近やっていない部位をいちばん多く含むメニュー。同じ数なら、渡した順で先のもの。
 * どのメニューにも含まれなければ null。
 */
export function recommendRoutine(
  routines: { id: string; items: { exercise: { bodyPart: BodyPart } }[] }[],
  untrained: BodyPart[],
): RoutineRecommendation | null {
  let best: RoutineRecommendation | null = null;
  for (const routine of routines) {
    const parts = new Set(routine.items.map((item) => item.exercise.bodyPart));
    const covered = untrained.filter((part) => parts.has(part));
    if (covered.length > (best?.bodyParts.length ?? 0)) {
      best = { routineId: routine.id, bodyParts: covered };
    }
  }
  return best;
}
