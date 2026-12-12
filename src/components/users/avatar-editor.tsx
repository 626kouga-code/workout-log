"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { FormError } from "@/components/form/field";
import {
  displaySize,
  initialView,
  MAX_ZOOM,
  MIN_ZOOM,
  moveView,
  toCrop,
  zoomView,
  type CropView,
} from "@/lib/avatar-crop";
import { Avatar } from "./avatar";

const UPLOAD_URL = "/api/uploads/avatar";
const ACCEPT = "image/jpeg,image/png,image/webp";
/** 切り抜きの枠の一辺（px） */
const VIEWPORT = 256;
/** 矢印キー 1 回で動かす量（px。Shift を押しながらなら大きく） */
const KEY_STEP = 8;
const KEY_STEP_LARGE = 40;

type Picked = { file: File; url: string };

/**
 * アイコンの変更（F-71）。画像を選ぶと正方形の枠が出て、ドラッグ（または矢印キー）で位置を、
 * スライダーで拡大率を決めて「アイコンを保存」する。切り抜きはサーバーで行う（範囲だけ送る）。
 */
export function AvatarEditor({
  user,
}: {
  user: { displayName: string; avatarUrl: string | null };
}) {
  const router = useRouter();
  const id = useId();
  const [current, setCurrent] = useState(user.avatarUrl);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [view, setView] = useState<CropView | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  // 選んだ画像のプレビュー用 URL は、使い終わったら解放する
  useEffect(() => {
    return () => {
      if (picked) URL.revokeObjectURL(picked.url);
    };
  }, [picked]);

  const pick = (file: File | undefined) => {
    setError(null);
    setSaved(null);
    if (!file) return;
    setView(null);
    setPicked({ file, url: URL.createObjectURL(file) });
  };

  const cancel = () => {
    setPicked(null);
    setView(null);
  };

  const save = async () => {
    if (!picked || !view) return;
    setError(null);
    setSaving(true);
    const form = new FormData();
    form.set("file", picked.file);
    form.set("crop", JSON.stringify(toCrop(view)));
    try {
      const response = await fetch(UPLOAD_URL, { method: "POST", body: form });
      const body = (await response.json().catch(() => null)) as
        { avatarUrl: string } | { error?: { message?: string } } | null;
      if (!response.ok || !body || !("avatarUrl" in body)) {
        setError(
          (body && "error" in body && body.error?.message) ||
            "アイコンを保存できませんでした",
        );
        return;
      }
      setCurrent(body.avatarUrl);
      setPicked(null);
      setView(null);
      setSaved("アイコンを変更しました");
      router.refresh();
    } catch {
      setError("アイコンを送れませんでした。通信を確認してください");
    } finally {
      setSaving(false);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!view) return;
    const step = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP;
    // 矢印の向きに「見える範囲」を動かす（画像はその逆へずれる）
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    setView(moveView(view, move[0], move[1]));
  };

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="flex w-full flex-col gap-3"
    >
      <h2 id={`${id}-heading`} className="text-sm font-medium">
        アイコン
      </h2>
      <FormError message={error ?? undefined} />

      {!picked ? (
        <div className="flex items-center gap-4">
          <Avatar
            user={{ displayName: user.displayName, avatarUrl: current }}
            size={80}
            alt="今のアイコン"
          />
          <input
            id={`${id}-file`}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            onChange={(event) => {
              pick(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <label
            htmlFor={`${id}-file`}
            className="flex min-h-11 cursor-pointer items-center rounded-lg border border-neutral-300 px-4 text-sm font-bold text-blue-600 hover:bg-neutral-50"
          >
            画像を選ぶ
          </label>
          <p role="status" className="text-sm text-green-700">
            {saved}
          </p>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3">
          <div
            role="group"
            tabIndex={0}
            aria-label="切り抜く範囲（ドラッグか矢印キーで動かせます）"
            aria-describedby={`${id}-crop-hint`}
            onKeyDown={onKeyDown}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerMove={(event) => {
              if (!drag.current || !view) return;
              const dx = event.clientX - drag.current.x;
              const dy = event.clientY - drag.current.y;
              drag.current = { x: event.clientX, y: event.clientY };
              setView(moveView(view, dx, dy));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            style={{ width: VIEWPORT, height: VIEWPORT }}
            className="relative cursor-move touch-none overflow-hidden rounded-lg bg-neutral-900 outline-offset-2 select-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- 端末の中の画像（blob: の URL）をそのまま見せる */}
            <img
              src={picked.url}
              alt="選んだ画像"
              draggable={false}
              onError={() => {
                cancel();
                setError(
                  "この画像は使えません。JPEG・PNG・WebP の画像を選んでください",
                );
              }}
              onLoad={(event) =>
                setView(
                  initialView(
                    event.currentTarget.naturalWidth,
                    event.currentTarget.naturalHeight,
                    VIEWPORT,
                  ),
                )
              }
              style={
                view
                  ? {
                      position: "absolute",
                      left: view.offsetX,
                      top: view.offsetY,
                      width: displaySize(view).width,
                      maxWidth: "none",
                    }
                  : { visibility: "hidden" }
              }
            />
            {/* 丸いアイコンになる所の目安 */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            />
          </div>
          <p id={`${id}-crop-hint`} className="text-xs text-neutral-500">
            丸の中がアイコンになります。
          </p>
          <label className="flex items-center gap-2 text-sm">
            拡大
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.01}
              value={view?.zoom ?? MIN_ZOOM}
              disabled={!view}
              onChange={(event) =>
                view && setView(zoomView(view, Number(event.target.value)))
              }
              className="w-48"
            />
          </label>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => void save()}
              disabled={!view || saving}
              className="min-h-11 rounded-lg bg-blue-600 px-4 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "保存しています…" : "アイコンを保存"}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={saving}
              className="min-h-11 rounded-lg border border-neutral-300 px-4 text-sm font-bold"
            >
              やめる
            </button>
          </div>
        </div>
      )}
      <p className="text-xs text-neutral-500">
        JPEG・PNG・WebP、10MB まで。位置情報などは消してから保存します
      </p>
    </section>
  );
}
