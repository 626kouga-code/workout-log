import { z } from "zod";

/** 設定（S-44、updateSettings）。画面とサーバーで同じものを使う */
export const settingsSchema = z.object({
  /** 記録中に画面を消さない（Screen Wake Lock。docs/03「PWA」） */
  keepScreenAwake: z.boolean(),
});

export type Settings = z.output<typeof settingsSchema>;
