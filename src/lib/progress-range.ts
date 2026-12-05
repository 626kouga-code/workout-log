import { addMonthsToDate } from "@/lib/date";

/** グラフの期間（種目別グラフ F-30・体重の推移 F-41 で共通）。URL の ?range= に持つ */

export const PROGRESS_RANGES = ["1m", "3m", "1y", "all"] as const;
export type ProgressRange = (typeof PROGRESS_RANGES)[number];

export const PROGRESS_RANGE_LABELS: Record<ProgressRange, string> = {
  "1m": "1か月",
  "3m": "3か月",
  "1y": "1年",
  all: "すべて",
};

export const DEFAULT_PROGRESS_RANGE: ProgressRange = "3m";

/** URL の ?range= を読む。不正な値・未指定は既定の期間 */
export function parseProgressRange(value: unknown): ProgressRange {
  return PROGRESS_RANGES.includes(value as ProgressRange)
    ? (value as ProgressRange)
    : DEFAULT_PROGRESS_RANGE;
}

const RANGE_MONTHS: Record<Exclude<ProgressRange, "all">, number> = {
  "1m": 1,
  "3m": 3,
  "1y": 12,
};

/** 期間の最初の日（日本時間の日付）。「すべて」なら null */
export function progressRangeStart(
  today: string,
  range: ProgressRange,
): string | null {
  return range === "all" ? null : addMonthsToDate(today, -RANGE_MONTHS[range]);
}
