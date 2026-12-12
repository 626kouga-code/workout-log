"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  likePostAction,
  unlikePostAction,
} from "@/server/posts/reaction-actions";

/** 見ている人の状態（いいね・コメントができるか） */
export type ViewerStatus = "guest" | "unverified" | "verified";

/**
 * いいねボタン（F-60）。押すとすぐ表示を変え（楽観的な更新）、失敗したら元に戻す。
 * 未ログインならログインへの案内、メール未確認ならその旨を出す。
 */
export function LikeButton({
  postId,
  initialCount,
  initialLiked,
  viewer,
}: {
  postId: string;
  initialCount: number;
  initialLiked: boolean;
  viewer: ViewerStatus;
}) {
  const [state, setState] = useState({
    liked: initialLiked,
    count: initialCount,
  });
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const label = `いいね ${state.count} 件`;
  const content = (
    <>
      <span aria-hidden="true">{state.liked ? "♥" : "♡"}</span>
      <span className="tabular-nums">{state.count}</span>
    </>
  );
  const className = `inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-sm ${
    state.liked ? "text-pink-600" : "text-neutral-600"
  } hover:bg-neutral-100`;

  if (viewer === "guest") {
    return (
      <Link
        href={`/login?next=${encodeURIComponent(`/posts/${postId}`)}`}
        aria-label={`${label}（ログインするといいねできます）`}
        className={className}
      >
        {content}
      </Link>
    );
  }

  const toggle = () => {
    setMessage(null);
    if (viewer === "unverified") {
      setMessage("いいねするには、メールアドレスの確認が必要です");
      return;
    }
    const before = state;
    const next = {
      liked: !before.liked,
      count: before.count + (before.liked ? -1 : 1),
    };
    setState(next);
    startTransition(async () => {
      const result = await (before.liked ? unlikePostAction : likePostAction)(
        postId,
      );
      if (!result.ok) {
        setState(before);
        setMessage(result.error.message);
        return;
      }
      // ほかの人のいいねも反映した、サーバーの数に合わせる
      setState({ liked: result.data.liked, count: result.data.likeCount });
    });
  };

  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-pressed={state.liked}
        aria-label={label}
        className={className}
      >
        {content}
      </button>
      {message && (
        <span role="alert" className="text-xs text-red-600">
          {message}
        </span>
      )}
    </span>
  );
}
