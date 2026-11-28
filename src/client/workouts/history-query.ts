/**
 * 履歴リスト（F-15）の TanStack Query のキー。絞り込みの条件ごとに後ろへ付ける。
 * ワークアウトを編集・削除したときに、このキーのキャッシュを無効にして取り直す。
 */
export const HISTORY_QUERY_KEY = ["workout-history"];
