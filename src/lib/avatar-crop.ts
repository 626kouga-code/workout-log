import type { AvatarCrop } from "@/lib/validation/profile";

/**
 * アイコンの切り抜き画面（F-71）の計算。正方形の枠（一辺 viewport px）の中に画像を置き、
 * 拡大率（zoom、1 で短い辺が枠にぴったり）と位置（offset：枠の左上から見た画像の左上、0 以下）で、
 * どこを切り抜くかを決める。画像は必ず枠を覆う（枠の中に余白を作らない）。
 */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;

export type CropView = {
  /** 画像の大きさ（向きを補正した見た目のまま） */
  imageWidth: number;
  imageHeight: number;
  /** 枠の一辺（px） */
  viewport: number;
  zoom: number;
  /** 枠の左上から見た、画像の左上の位置（px、0 以下） */
  offsetX: number;
  offsetY: number;
};

/** 枠の中での画像の表示の大きさ */
export function displaySize(view: Omit<CropView, "offsetX" | "offsetY">) {
  const scale =
    (view.viewport / Math.min(view.imageWidth, view.imageHeight)) * view.zoom;
  return { width: view.imageWidth * scale, height: view.imageHeight * scale };
}

/** 画像が枠を覆うように位置を収める */
export function clampOffset(view: CropView): CropView {
  const { width, height } = displaySize(view);
  return {
    ...view,
    offsetX: clamp(view.offsetX, view.viewport - width, 0),
    offsetY: clamp(view.offsetY, view.viewport - height, 0),
  };
}

/** 画像を選んだ直後：拡大なし・真ん中 */
export function initialView(
  imageWidth: number,
  imageHeight: number,
  viewport: number,
): CropView {
  const base = { imageWidth, imageHeight, viewport, zoom: MIN_ZOOM };
  const { width, height } = displaySize(base);
  return {
    ...base,
    offsetX: (viewport - width) / 2,
    offsetY: (viewport - height) / 2,
  };
}

/** 位置をずらす（ドラッグ・矢印キー） */
export function moveView(view: CropView, dx: number, dy: number): CropView {
  return clampOffset({
    ...view,
    offsetX: view.offsetX + dx,
    offsetY: view.offsetY + dy,
  });
}

/** 拡大率を変える。枠の真ん中に見えている所を中心にして拡大・縮小する */
export function zoomView(view: CropView, zoom: number): CropView {
  const next = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  const ratio = next / view.zoom;
  const center = view.viewport / 2;
  return clampOffset({
    ...view,
    zoom: next,
    offsetX: center - (center - view.offsetX) * ratio,
    offsetY: center - (center - view.offsetY) * ratio,
  });
}

/** 枠に見えている範囲を、サーバーに送る割合（0〜1）に直す */
export function toCrop(view: CropView): AvatarCrop {
  const { width, height } = displaySize(view);
  return {
    x: clamp(-view.offsetX / width, 0, 1),
    y: clamp(-view.offsetY / height, 0, 1),
    size: clamp(1 / view.zoom, 0, 1),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
