/**
 * ワークアウトの集計（完了画面 S-12 と履歴リストで共通に使う）。
 * 端末（Dexie）の記録とサーバー（DB）の記録のどちらからでも使えるよう、必要な項目だけを受け取る。
 */

type SetForStats = {
  weightKg: number | null;
  reps: number | null;
  /** 端末では ISO 文字列、サーバーでは Date。完了していなければ null */
  completedAt: string | Date | null;
};

/** 完了したセットだけを取り出す */
export function completedSets<T extends SetForStats>(sets: T[]): T[] {
  return sets.filter((set) => set.completedAt !== null);
}

/** 総ボリューム（完了したセットの 重量 × 回数 の合計、kg） */
export function totalVolumeKg(sets: SetForStats[]): number {
  const volume = completedSets(sets).reduce(
    (sum, set) =>
      set.weightKg !== null && set.reps !== null
        ? sum + set.weightKg * set.reps
        : sum,
    0,
  );
  // 0.25kg 刻み × 整数回なので、小数の誤差を丸めておく
  return Math.round(volume * 100) / 100;
}

/** 所要時間（分、切り捨て）。記録中（終了時刻なし）なら null */
export function durationMinutes(
  startedAt: string | Date,
  finishedAt: string | Date | null,
): number | null {
  if (finishedAt === null) return null;
  const ms = new Date(finishedAt).getTime() - new Date(startedAt).getTime();
  return Math.max(0, Math.floor(ms / 60_000));
}
