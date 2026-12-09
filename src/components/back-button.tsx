"use client";

import { useRouter } from "next/navigation";

/**
 * 「← 戻る」。来た画面（ホーム・みんなの投稿など）へ、ブラウザの「戻る」と同じように戻る。
 * 新しいタブで URL を直接開いたときなど、戻る履歴がなければ fallback へ移る。
 */
export function BackButton({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();
  const back = () => {
    if (window.history.length > 1) router.back();
    else router.push(fallback);
  };
  return (
    <button
      type="button"
      onClick={back}
      className="text-sm text-blue-600 underline"
    >
      ← 戻る
    </button>
  );
}
