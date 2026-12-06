import "server-only";
import sharp from "sharp";
import { AppError } from "@/lib/errors";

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
