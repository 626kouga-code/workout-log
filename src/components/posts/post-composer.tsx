"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { FormError } from "@/components/form/field";
import { toDisplayDate } from "@/lib/date";
import {
  POST_BODY_MAX_LENGTH,
  POST_IMAGES_MAX,
  postSchema,
} from "@/lib/validation/post";
import { createPostAction } from "@/server/posts/actions";
import type { PostableWorkout } from "@/server/posts/post-service";
import { TIMELINE_QUERY_KEY } from "./timeline";

type UploadedImage = { id: string; width: number; height: number };

const UPLOAD_URL = "/api/uploads/post-images";
const ACCEPT = "image/jpeg,image/png,image/webp";

/** 画像を 1 枚アップロードする（#21）。失敗したらエラーの文を投げる */
async function uploadImage(file: File): Promise<UploadedImage> {
  const form = new FormData();
  form.set("file", file);
  let response: Response;
  try {
    response = await fetch(UPLOAD_URL, { method: "POST", body: form });
  } catch {
    throw new Error("画像を送れませんでした。通信を確認してください");
  }
  const body = (await response.json().catch(() => null)) as
    UploadedImage | { error?: { message?: string } } | null;
  if (!response.ok || !body || !("id" in body)) {
    throw new Error(
      (body && "error" in body && body.error?.message) ||
        "画像を送れませんでした",
    );
  }
  return body;
}

/**
 * 投稿作成（S-05、F-50〜F-52）。本文・画像（4 枚まで。選んだらすぐ 1 枚ずつ送る）・ワークアウトの添付。
 * 投稿したら投稿詳細へ移る。
 */
export function PostComposer({
  workouts,
  initialWorkoutId,
}: {
  workouts: PostableWorkout[];
  initialWorkoutId: string | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  // 本文は入力欄の実際の値を正とする（画面の準備ができる前に入力された分も失わないように）。
  // body は残り文字数の表示用
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState("");
  useEffect(() => {
    if (bodyInput.current) setBody(bodyInput.current.value);
  }, []);
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [workoutId, setWorkoutId] = useState<string | null>(initialWorkoutId);
  const [uploading, setUploading] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remaining = POST_BODY_MAX_LENGTH - body.trim().length;
  const canAddImage = images.length + uploading < POST_IMAGES_MAX;

  const addImages = async (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const room = POST_IMAGES_MAX - images.length - uploading;
    const picked = [...files].slice(0, room);
    if (files.length > room) {
      setError(`画像は ${POST_IMAGES_MAX} 枚までです`);
    }
    // 1 枚ずつ順に送る（選んだ順に並べる）
    for (const file of picked) {
      setUploading((n) => n + 1);
      try {
        const image = await uploadImage(file);
        setImages((current) => [...current, image]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "画像を送れませんでした");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const input = {
      body: bodyInput.current?.value ?? body,
      imageIds: images.map((image) => image.id),
      workoutId,
    };
    const parsed = postSchema.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "入力内容を確認してください");
      return;
    }
    setSubmitting(true);
    const result = await createPostAction(input);
    if (!result.ok) {
      setSubmitting(false);
      setError(result.error.message);
      return;
    }
    // 戻ったときのタイムラインに、今の投稿が出るように
    void queryClient.invalidateQueries({ queryKey: TIMELINE_QUERY_KEY });
    router.push(`/posts/${result.data.id}`);
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="投稿の作成"
      className="flex w-full flex-col gap-4"
    >
      <FormError message={error ?? undefined} />

      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-body`} className="text-sm font-medium">
          本文
        </label>
        <textarea
          id={`${id}-body`}
          ref={bodyInput}
          name="body"
          defaultValue=""
          onChange={(event) => setBody(event.target.value)}
          rows={5}
          placeholder="今日のトレーニングはどうでしたか？"
          aria-describedby={`${id}-count`}
          className="rounded-lg border border-neutral-300 px-3 py-2 text-base"
        />
        <p
          id={`${id}-count`}
          className={`text-right text-xs ${remaining < 0 ? "text-red-600" : "text-neutral-500"}`}
        >
          残り {remaining} 文字
        </p>
      </div>

      <section aria-labelledby={`${id}-images`} className="flex flex-col gap-2">
        <h2 id={`${id}-images`} className="text-sm font-medium">
          画像（{POST_IMAGES_MAX} 枚まで）
        </h2>
        {(images.length > 0 || uploading > 0) && (
          <ul aria-label="添付する画像" className="grid grid-cols-4 gap-2">
            {images.map((image, index) => (
              <li key={image.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- 署名付き URL へ転送する画像は next/image の最適化を通さない */}
                <img
                  src={`/api/images/${image.id}?size=thumb`}
                  alt={`画像${index + 1}`}
                  className="aspect-square w-full rounded-lg object-cover"
                />
                <button
                  type="button"
                  onClick={() =>
                    setImages((current) =>
                      current.filter((item) => item.id !== image.id),
                    )
                  }
                  aria-label={`画像${index + 1}を外す`}
                  className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
                >
                  ×
                </button>
              </li>
            ))}
            {Array.from({ length: uploading }, (_, i) => (
              <li
                key={`uploading-${i}`}
                className="flex aspect-square items-center justify-center rounded-lg bg-neutral-100 text-xs text-neutral-500"
              >
                送信中…
              </li>
            ))}
          </ul>
        )}
        <input
          ref={fileInput}
          id={`${id}-file`}
          type="file"
          accept={ACCEPT}
          multiple
          className="sr-only"
          onChange={(event) => {
            void addImages(event.target.files);
            // 同じファイルを選び直しても反応するよう、選んだ内容を空にする
            event.target.value = "";
          }}
        />
        <label
          htmlFor={`${id}-file`}
          aria-disabled={!canAddImage}
          className={`flex min-h-11 items-center justify-center rounded-lg border border-dashed border-neutral-300 text-sm ${
            canAddImage
              ? "cursor-pointer text-blue-600 hover:bg-neutral-50"
              : "pointer-events-none text-neutral-400"
          }`}
        >
          画像を追加
        </label>
        <p className="text-xs text-neutral-500">
          JPEG・PNG・WebP、1 枚 10MB まで。位置情報などは消してから保存します
        </p>
      </section>

      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-workout`} className="text-sm font-medium">
          ワークアウトを添付
        </label>
        <select
          id={`${id}-workout`}
          value={workoutId ?? ""}
          onChange={(event) => setWorkoutId(event.target.value || null)}
          className="min-h-11 rounded-lg border border-neutral-300 bg-white px-3"
        >
          <option value="">添付しない</option>
          {workouts.map((workout) => (
            <option key={workout.id} value={workout.id}>
              {toDisplayDate(workout.performedOn)}
              {workout.exerciseNames.join("・") || "種目なし"}
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        disabled={submitting || uploading > 0}
        className="min-h-11 rounded-lg bg-blue-600 px-4 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {submitting ? "投稿しています…" : "投稿する"}
      </button>
    </form>
  );
}
