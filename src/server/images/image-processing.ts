import "server-only";
import sharp from "sharp";
import { AppError } from "@/lib/errors";
import type { AvatarCrop } from "@/lib/validation/profile";

/**
 * 画像の検証と変換（F-51、docs/03「画像」）。投稿画像とアイコンで共通に使う。
 * - 形式はファイル名や Content-Type ではなく、中身で判定する（JPEG・PNG・WebP のみ。GIF は不可）
 * - 向きを補正し（スマホの写真の Exif の向き情報を画素に反映）、Exif（位置情報など）は付けずに書き出す
 * - 表示用（長辺 2048px）とサムネイル（長辺 640px）を WebP で作る。小さい画像は拡大しない
 */

/** 1 枚の上限（10MB） */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export const DISPLAY_MAX_EDGE = 2048;
export const THUMBNAIL_MAX_EDGE = 640;

const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp"]);

const UNSUPPORTED_MESSAGE = "JPEG・PNG・WebP の画像を選んでください";
const TOO_LARGE_MESSAGE = "画像は 1 枚 10MB までです";

/** 変換した画像 1 つ */
export type ProcessedImage = {
  data: Buffer;
  width: number;
  height: number;
};

export type ProcessedImages = {
  display: ProcessedImage;
  thumbnail: ProcessedImage;
};

/** 大きさの上限を確かめる（中身を読む前に、ファイルの大きさだけで判定できるように分けておく） */
export function assertImageSize(bytes: number): void {
  if (bytes > MAX_IMAGE_BYTES) {
    throw new AppError("PAYLOAD_TOO_LARGE", TOO_LARGE_MESSAGE);
  }
}

/** 画像を検証し、表示用とサムネイルを作る。受け付けない画像なら AppError */
export async function processImage(input: Buffer): Promise<ProcessedImages> {
  await assertAcceptedImage(input);

  try {
    const [display, thumbnail] = await Promise.all([
      resizeToWebp(input, DISPLAY_MAX_EDGE),
      resizeToWebp(input, THUMBNAIL_MAX_EDGE),
    ]);
    return { display, thumbnail };
  } catch {
    // 先頭は正しいが途中が壊れているファイルなど
    throw new AppError("VALIDATION_ERROR", UNSUPPORTED_MESSAGE);
  }
}

/** アイコンの一辺（px） */
export const AVATAR_EDGE = 400;

/**
 * アイコン（F-71）。向きを補正した画像から、指定の範囲（正方形）を切り抜き、400×400 の WebP にする。
 * 範囲は割合で受け取り、画素に直したあと画像の中に収める（端の丸めではみ出さないように）。
 */
export async function processAvatar(
  input: Buffer,
  crop: AvatarCrop,
): Promise<ProcessedImage> {
  await assertAcceptedImage(input);
  try {
    // 向きの補正を先に済ませてから大きさを測る（画面で選んだ範囲は、補正後の見た目に対するもの）
    const rotated = await sharp(input).rotate().toBuffer({
      resolveWithObject: true,
    });
    const { width, height } = rotated.info;
    const edge = Math.max(
      1,
      Math.min(Math.round(crop.size * Math.min(width, height)), width, height),
    );
    const left = clamp(Math.round(crop.x * width), 0, width - edge);
    const top = clamp(Math.round(crop.y * height), 0, height - edge);
    const { data, info } = await sharp(rotated.data)
      .extract({ left, top, width: edge, height: edge })
      .resize({ width: AVATAR_EDGE, height: AVATAR_EDGE, fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new AppError("VALIDATION_ERROR", UNSUPPORTED_MESSAGE);
  }
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

/** 大きさと形式（中身で判定）を確かめる。受け付けない画像なら AppError */
async function assertAcceptedImage(input: Buffer): Promise<void> {
  assertImageSize(input.length);
  let format: string | undefined;
  try {
    // 中身の先頭（マジックナンバー）から形式を判定する。画像でなければ例外になる
    format = (await sharp(input).metadata()).format;
  } catch {
    throw new AppError("VALIDATION_ERROR", UNSUPPORTED_MESSAGE);
  }
  if (!format || !ACCEPTED_FORMATS.has(format)) {
    throw new AppError("VALIDATION_ERROR", UNSUPPORTED_MESSAGE);
  }
}

async function resizeToWebp(
  input: Buffer,
  maxEdge: number,
): Promise<ProcessedImage> {
  const { data, info } = await sharp(input)
    // Exif の向き情報に合わせて回転する（回転したあとは向き情報を付けない）
    .rotate()
    .resize({
      width: maxEdge,
      height: maxEdge,
      fit: "inside",
      withoutEnlargement: true,
    })
    // withMetadata() を呼ばないので、Exif・ICC などのメタデータは書き出さない
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
