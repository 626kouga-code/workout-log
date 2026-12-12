import { z } from "zod";

/** 退会（F-06、deleteAccountAction）。画面とサーバーで同じものを使う */
export const deleteAccountSchema = z.object({
  password: z.string().min(1, "パスワードを入力してください"),
});

export type DeleteAccountInput = z.input<typeof deleteAccountSchema>;
