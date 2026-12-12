"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, useTransition } from "react";
import type { ViewerStatus } from "@/components/posts/like-button";
import { TIMELINE_QUERY_KEY } from "@/components/posts/timeline";
import { followAction, unfollowAction } from "@/server/users/actions";

/**
 * フォローボタン（F-72）。押すとすぐ表示を変え（楽観的な更新）、失敗したら元に戻す。
 * フォロワー数も一緒に変えるので、数の表示もここで持つ。
 * 未ログインならログインへの案内、メール未確認ならその旨を出す。
 */
export function FollowButton({
  handle,
  initialFollowing,
  initialFollowerCount,
  viewer,
}: {
  handle: string;
  initialFollowing: boolean;
  initialFollowerCount: number;
  viewer: ViewerStatus;
}) {
  const queryClient = useQueryClient();
  const [state, setState] = useState({
    following: initialFollowing,
    followerCount: initialFollowerCount,
  });
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const countLink = (
    <Link
      href={`/users/${handle}/followers`}
      className="text-sm hover:underline"
    >
      <span className="font-bold tabular-nums">{state.followerCount}</span>{" "}
      <span className="text-neutral-600">フォロワー</span>
    </Link>
  );
  const buttonClass = `min-h-11 rounded-full px-5 text-sm font-bold ${
    state.following
      ? "border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50"
      : "bg-blue-600 text-white hover:bg-blue-700"
  } disabled:opacity-50`;

  if (viewer === "guest") {
    return (
      <div className="flex flex-wrap items-center gap-4">
        {countLink}
        <Link
          href={`/login?next=${encodeURIComponent(`/users/${handle}`)}`}
          className={`${buttonClass} inline-flex items-center`}
        >
          ログインしてフォロー
        </Link>
      </div>
    );
  }

  const toggle = () => {
    setMessage(null);
    if (viewer === "unverified") {
      setMessage("フォローするには、メールアドレスの確認が必要です");
      return;
    }
    const before = state;
    setState({
      following: !before.following,
      followerCount: before.followerCount + (before.following ? -1 : 1),
    });
    startTransition(async () => {
      const result = await (before.following ? unfollowAction : followAction)(
        handle,
      );
      if (!result.ok) {
        setState(before);
        setMessage(result.error.message);
        return;
      }
      setState({
        following: result.data.following,
        followerCount: result.data.followerCount,
      });
      // ホームタイムラインに出る投稿が変わるので、次に開いたときに取り直す
      void queryClient.invalidateQueries({ queryKey: TIMELINE_QUERY_KEY });
    });
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-4">
        {countLink}
        <button
          type="button"
          onClick={toggle}
          disabled={pending}
          className={buttonClass}
        >
          {state.following ? "フォローを解除" : "フォローする"}
        </button>
      </div>
      {message && (
        <p role="alert" className="text-sm text-red-600">
          {message}
        </p>
      )}
    </div>
  );
}
