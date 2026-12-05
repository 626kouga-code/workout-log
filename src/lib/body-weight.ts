/**
 * 体重の推移（F-41）と目標との差（F-42）の計算。
 * 移動平均は「日付で 7 日間」（ユーザーの決定）：各記録の日について、
 * その日を含む過去 7 日（6 日前〜当日）にある記録だけを平均する。記録のない日は数えない。
 */

export const MOVING_AVERAGE_DAYS = 7;

/** 体重の記録 1 件（測定日は日本時間の日付 "YYYY-MM-DD"） */
export type WeightRecord = {
  measuredOn: string;
  weightKg: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (date: string) =>
  Math.round(new Date(`${date}T00:00:00.000Z`).getTime() / DAY_MS);

const roundTenth = (value: number) => Math.round(value * 10) / 10;

/**
 * 記録ごとの 7 日間の移動平均（0.1kg に丸める）。測定日 → 平均 の Map で返す。
 * 期間の最初の日の平均にも前の記録が要るので、呼ぶ側は期間の開始の 6 日前から渡す。
 */
export function movingAverages(records: WeightRecord[]): Map<string, number> {
  const sorted = [...records].sort((a, b) =>
    a.measuredOn.localeCompare(b.measuredOn),
  );
  const result = new Map<string, number>();
  let start = 0;
  let sum = 0;
  for (let end = 0; end < sorted.length; end++) {
    const today = dayNumber(sorted[end].measuredOn);
    sum += sorted[end].weightKg;
    // 7 日より前の記録を外す
    while (dayNumber(sorted[start].measuredOn) <= today - MOVING_AVERAGE_DAYS) {
      sum -= sorted[start].weightKg;
      start++;
    }
    result.set(sorted[end].measuredOn, roundTenth(sum / (end - start + 1)));
  }
  return result;
}

/** 最新の体重と目標との差（kg、0.1 に丸める。プラスなら目標より重い）。どちらかがなければ null */
export function targetDiffKg(
  latestKg: number | null,
  targetKg: number | null,
): number | null {
  if (latestKg === null || targetKg === null) return null;
  return roundTenth(latestKg - targetKg);
}
