"use client";

import { useEffect, useState } from "react";

type Image = { id: string; width: number; height: number };

/**
 * 投稿の画像（F-51）。サムネイルを並べ、タップで表示用（長辺 2048px）を全画面で見せる。
 * 画像の URL は変わらない /api/images/[id] で、開いたときに署名付き URL へ転送される（#21）。
 */
export function PostImages({ images }: { images: Image[] }) {
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (open === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (images.length === 0) return null;
  const columns = images.length === 1 ? "grid-cols-1" : "grid-cols-2";

  return (
    <>
      <ul aria-label="画像" className={`grid ${columns} gap-1`}>
        {images.map((image, index) => (
          <li key={image.id}>
            <button
              type="button"
              onClick={() => setOpen(index)}
              aria-label={`画像${index + 1}を拡大`}
              className="block w-full overflow-hidden rounded-lg bg-neutral-100"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- 署名付き URL へ転送する画像は next/image の最適化を通さない */}
              <img
                src={`/api/images/${image.id}?size=thumb`}
                alt={`画像${index + 1}`}
                width={image.width}
                height={image.height}
                loading="lazy"
                className={`w-full object-cover ${images.length === 1 ? "max-h-96" : "aspect-square"}`}
              />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`画像${open + 1}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setOpen(null)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 同上 */}
          <img
            src={`/api/images/${images[open].id}`}
            alt={`画像${open + 1}（拡大）`}
            className="max-h-full max-w-full object-contain"
          />
          <button
            type="button"
            onClick={() => setOpen(null)}
            className="absolute top-4 right-4 flex size-11 items-center justify-center rounded-full bg-white/20 text-2xl text-white"
            aria-label="閉じる"
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
