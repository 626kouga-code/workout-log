import { z } from "zod";
import { DISPLAY_NAME_MAX_LENGTH } from "./auth";

/** プロフィール編集（F-71、updateProfile）とアイコンの切り抜き範囲。画面とサーバーで同じものを使う */

export const BIO_MAX_LENGTH = 160;

export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "表示名を入力してください")
    .max(
      DISPLAY_NAME_MAX_LENGTH,
      `表示名は ${DISPLAY_NAME_MAX_LENGTH} 文字以内で入力してください`,
    ),
  bio: z
    .string()
    .trim()
    .max(
      BIO_MAX_LENGTH,
      `自己紹介は ${BIO_MAX_LENGTH} 文字以内で入力してください`,
    ),
});

export type ProfileInput = z.input<typeof profileSchema>;
export type ProfileData = z.output<typeof profileSchema>;

const ratio = z.number().finite().min(0).max(1);

/**
 * アイコンの切り抜き範囲（正方形）。向きを補正したあとの画像に対する割合（0〜1）で表す。
 * - x・y：左上の位置（画像の幅・高さに対する割合）
 * - size：一辺の長さ（画像の短いほうの辺に対する割合）
 * 範囲が画像からはみ出す値は受け付けない（サーバーでも画素に直したあとに収める）。
 */
export const avatarCropSchema = z.object({
  x: ratio,
  y: ratio,
  size: z.number().finite().gt(0).max(1),
});

export type AvatarCrop = z.output<typeof avatarCropSchema>;

/** 切り抜かない（中央の正方形）ときの範囲を、画像の大きさから作る */
export function centerCrop(width: number, height: number): AvatarCrop {
  const edge = Math.min(width, height);
  return {
    x: (width - edge) / 2 / width,
    y: (height - edge) / 2 / height,
    size: 1,
  };
}
