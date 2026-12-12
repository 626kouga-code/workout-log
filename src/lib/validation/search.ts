import { z } from "zod";

/** ユーザー検索（F-74）の検索語。画面とサーバーで同じものを使う */

export const SEARCH_QUERY_MAX_LENGTH = 50;

/** 前後の空白を除く。空文字は「まだ何も検索していない」 */
export const searchQuerySchema = z
  .string()
  .trim()
  .max(
    SEARCH_QUERY_MAX_LENGTH,
    `検索する言葉は ${SEARCH_QUERY_MAX_LENGTH} 文字以内にしてください`,
  );
