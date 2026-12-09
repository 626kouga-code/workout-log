"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deletePostAction } from "@/server/posts/actions";
import { TIMELINE_QUERY_KEY } from "./timeline";

/** 自分の投稿の削除（F-53）。確認してから消し、ホームへ戻る */
export function DeletePostButton({ postId }: { postId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const remove = () =>
    startTransition(async () => {
      const result = await deletePostAction(postId);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      // 消した投稿がタイムラインに残らないように
      void queryClient.invalidateQueries({ queryKey: TIMELINE_QUERY_KEY });
      router.push("/");
    });

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="min-h-9 rounded-lg border border-neutral-300 px-3 text-sm text-red-600 hover:bg-red-50"
      >
        投稿を削除
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-label="投稿の削除の確認"
      className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm"
    >
      <span className="flex-1">
        この投稿を削除しますか？画像も消え、元に戻せません（ワークアウトの記録は残ります）。
      </span>
      <button
        type="button"
        onClick={remove}
        disabled={pending}
        className="min-h-9 rounded-lg bg-red-600 px-3 font-bold text-white disabled:opacity-50"
      >
        削除する
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="min-h-9 rounded-lg border border-neutral-300 bg-white px-3"
      >
        やめる
      </button>
      {error && (
        <p role="alert" className="w-full text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
