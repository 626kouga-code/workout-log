"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect } from "react";
import { UNREAD_COUNT_QUERY_KEY } from "@/components/nav/unread-badge";
import { Avatar } from "@/components/users/avatar";
import { toDisplayDate, toJstDate, toJstTime } from "@/lib/date";
import type { Page } from "@/lib/pagination";
import { markNotificationsReadAction } from "@/server/notifications/actions";
import type { NotificationView } from "@/server/notifications/notification-service";

const MESSAGES: Record<NotificationView["type"], string> = {
  LIKE: "あなたの投稿にいいねしました",
  COMMENT: "あなたの投稿にコメントしました",
  REPLY: "あなたのコメントに返信しました",
  FOLLOW: "あなたをフォローしました",
};

/** 押したときの行き先：投稿（コメント・返信はそのコメントの位置）、フォローはその人のプロフィール */
export function notificationHref(n: NotificationView): string {
  if (n.type === "FOLLOW" || !n.postId) return `/users/${n.actor.handle}`;
  if ((n.type === "COMMENT" || n.type === "REPLY") && n.commentId) {
    return `/posts/${n.postId}#comment-${n.commentId}`;
  }
  return `/posts/${n.postId}`;
}

async function fetchNotifications(
  cursor: string | null,
): Promise<Page<NotificationView>> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  const res = await fetch(`/api/notifications?${params}`);
  if (!res.ok) throw new Error(`通知を取得できませんでした (${res.status})`);
  return res.json();
}

const buttonClass =
  "min-h-11 rounded-lg border border-neutral-300 px-4 text-sm font-bold";

/**
 * 通知一覧（S-30、F-80）。新しい順に 20 件ずつ、続きは「もっと見る」。
 * 開いたら未読をまとめて既読にし、ナビの未読数を 0 にする（F-81）。
 * 未読の強調は、開いた時点の状態のまま残す（どれが新しかったか分かるように）。
 */
export function NotificationList({
  initialPage,
}: {
  initialPage: Page<NotificationView>;
}) {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: ["notifications", "list"],
    queryFn: ({ pageParam }) => fetchNotifications(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    initialData: { pages: [initialPage], pageParams: [null] },
    // 既読にしたあと取り直すと強調が消えるので、開いている間は取り直さない。
    // 画面を離れたら捨てる（次に開いたときは、サーバーで取った新しい一覧を使う）
    staleTime: Infinity,
    gcTime: 0,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const hasUnread = initialPage.items.some((n) => !n.read);

  useEffect(() => {
    if (!hasUnread) return;
    void markNotificationsReadAction().then((result) => {
      if (result.ok) queryClient.setQueryData(UNREAD_COUNT_QUERY_KEY, 0);
    });
  }, [hasUnread, queryClient]);

  if (items.length === 0) {
    return <p className="text-sm text-neutral-500">まだ通知はありません。</p>;
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <ul aria-label="通知" className="flex w-full flex-col gap-2">
        {items.map((n) => {
          const createdAt = new Date(n.createdAt);
          return (
            <li key={n.id}>
              <Link
                href={notificationHref(n)}
                className={`flex items-start gap-3 rounded-xl border px-4 py-3 hover:bg-neutral-50 ${
                  n.read
                    ? "border-neutral-200 bg-white"
                    : "border-blue-200 bg-blue-50"
                }`}
              >
                <Avatar user={n.actor} size={40} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm">
                    {!n.read && <span className="sr-only">未読：</span>}
                    <span className="font-bold">{n.actor.displayName}</span>
                    さんが{MESSAGES[n.type]}
                  </span>
                  {n.excerpt && (
                    <span className="truncate text-sm text-neutral-600">
                      {n.excerpt}
                    </span>
                  )}
                  <time
                    dateTime={n.createdAt}
                    className="text-xs text-neutral-500"
                  >
                    {toDisplayDate(toJstDate(createdAt))} {toJstTime(createdAt)}
                  </time>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {query.isFetchNextPageError ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm">
          続きを読み込めませんでした。
          <button
            type="button"
            onClick={() => void query.fetchNextPage()}
            className={buttonClass}
          >
            再試行
          </button>
        </div>
      ) : (
        query.hasNextPage && (
          <button
            type="button"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            className={`${buttonClass} self-start disabled:opacity-50`}
          >
            {query.isFetchingNextPage ? "読み込み中…" : "もっと見る"}
          </button>
        )
      )}
    </div>
  );
}
