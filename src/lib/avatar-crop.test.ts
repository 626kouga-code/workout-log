import { describe, expect, it } from "vitest";
import {
  initialView,
  MAX_ZOOM,
  moveView,
  toCrop,
  zoomView,
} from "./avatar-crop";

const VIEWPORT = 200;

describe("アイコンの切り抜きの計算", () => {
  it("選んだ直後は拡大なし・真ん中（横長なら左右の端を落とす）", () => {
    const view = initialView(1200, 800, VIEWPORT);
    expect(view.offsetX).toBeCloseTo(-50);
    expect(view.offsetY).toBe(0);
    expect(toCrop(view)).toEqual({
      x: expect.closeTo(200 / 1200, 6),
      y: 0,
      size: 1,
    });
  });

  it("画像が枠を覆うように、動かせる範囲を収める", () => {
    const view = initialView(1200, 800, VIEWPORT);
    // 左端まで（画像を右へずらしきる）
    expect(moveView(view, 1000, 1000)).toEqual(
      expect.objectContaining({ offsetX: 0, offsetY: 0 }),
    );
    expect(toCrop(moveView(view, 1000, 0)).x).toBe(0);
    // 右端まで：見えている範囲の右端が画像の右端に重なる
    const right = toCrop(moveView(view, -1000, 0));
    expect(right.x + (right.size * 800) / 1200).toBeCloseTo(1);
  });

  it("拡大すると一辺が短くなり、枠の真ん中を中心に拡大する", () => {
    const view = zoomView(initialView(1000, 1000, VIEWPORT), 2);
    expect(toCrop(view)).toEqual({ x: 0.25, y: 0.25, size: 0.5 });
  });

  it("拡大率は 1〜3 に収め、縮めると位置も枠の中に戻す", () => {
    const zoomed = moveView(
      zoomView(initialView(1000, 1000, VIEWPORT), 3),
      -1000,
      -1000,
    );
    expect(zoomView(zoomed, 10).zoom).toBe(MAX_ZOOM);
    const back = zoomView(zoomed, 0.5);
    expect(back.zoom).toBe(1);
    expect(toCrop(back)).toEqual({ x: 0, y: 0, size: 1 });
  });
});
