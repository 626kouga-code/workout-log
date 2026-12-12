"use client";

import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import type { Page } from "@/lib/pagination";
import type {
  TimelinePost,
  TimelineScope,
} from "@/server/posts/timeline-service";
import type { ViewerStatus } from "./like-button";
import { PostCard } from "./post-card";

/** タイムラインの TanStack Query のキー。投稿・削除したら、このキーを無効にして取り直す */
export const TIMELINE_QUERY_KEY = ["timeline"];

/** 新着を確かめる間隔（F-57） */
export const NEW_POSTS_INTERVAL_MS = 30_000;

/**
 * どの投稿を並べるか。ホーム・全体のタイムラインと、プロフィールの投稿一覧（その人の投稿）。
 * プロフィールでは新着の確認をしない。
 */
export type TimelineSource =
  { scope: TimelineScope } | { scope: "user"; handle: string };

const LABELS: Record<TimelineScope, string> = {
  home: "ホームタイムライン",
  explore: "みんなの投稿",
};

function listUrl(source: TimelineSource): string {
  return source.scope === "user"
    ? `/api/users/${encodeURIComponent(source.handle)}/posts`
    : `/api/timeline/${source.scope}`;
}

async function fetchTimeline(
  source: TimelineSource,
  cursor: string | null,
): Promise<Page<TimelinePost>> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  const res = await fetch(`${listUrl(source)}?${params}`);
  if (!res.ok) throw new Error(`投稿を取得できませんでした (${res.status})`);
  return res.json();
}

async function fetchNewCount(
  scope: TimelineScope,
  since: string,
): Promise<number> {
  const res = await fetch(
    `/api/timeline/${scope}/new-count?since=${encodeURIComponent(since)}`,
  );
  if (!res.ok) throw new Error(`新着を確認できませんでした (${res.status})`);
  return ((await res.json()) as { count: number }).count;
}

const buttonClass =
  "min-h-11 rounded-lg border border-neutral-300 px-4 text-sm font-bold";

/**
 * タイムライン（ホーム F-55・全体 F-56）。新しい順に 20 件ずつ、下までスクロールすると続きを読む。
 * 30 秒ごとに先頭より新しい投稿（自分の投稿は数えない）を確かめ、あれば知らせる（F-57。プロフィールでは確かめない）。
 * 最初のページはサーバーで取って渡す。
 */
export function Timeline({
  source,
  initialPage,
  emptyMessage,
  viewer,
}: {
  source: TimelineSource;
  initialPage: Page<TimelinePost>;
  emptyMessage: React.ReactNode;
  /** 見ている人の状態（いいねボタンの出し分け） */
  viewer: ViewerStatus;
}) {
  const queryClient = useQueryClient();
  const scope = source.scope === "user" ? null : source.scope;
  const queryKey = [
    ...TIMELINE_QUERY_KEY,
    source.scope,
    ...(source.scope === "user" ? [source.handle] : []),
  ];
  const label =
    source.scope === "user" ? `@${source.handle} の投稿` : LABELS[source.scope];
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchTimeline(source, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    initialData: { pages: [initialPage], pageParams: [null] },
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const topId = items[0]?.id ?? null;

  // 新着の確認（先頭の投稿より新しいもの）。投稿がまだなければ確かめない
  const newCount = useQuery({
    queryKey: [...queryKey, "new-count", topId],
    queryFn: () => fetchNewCount(scope!, topId!),
    enabled: scope !== null && topId !== null,
    refetchInterval: NEW_POSTS_INTERVAL_MS,
    staleTime: 0,
  });

  /** 新着を反映する：先頭のページだけ残して取り直し、いちばん上へ */
  const showNewPosts = async () => {
    queryClient.setQueryData<InfiniteData<Page<TimelinePost>, string | null>>(
      queryKey,
      (data) =>
        data && {
          pages: data.pages.slice(0, 1),
          pageParams: data.pageParams.slice(0, 1),
        },
    );
    await query.refetch();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // リストの末尾が画面に入ったら続きを読む
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = sentinel.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
        void fetchNextPage();
      }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div className="flex w-full flex-col gap-3">
      {(newCount.data ?? 0) > 0 && (
        <button
          type="button"
          onClick={() => void showNewPosts()}
          className="sticky top-2 z-10 self-center rounded-full bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow"
        >
          新しい投稿があります（{newCount.data} 件）
        </button>
      )}

      {items.length === 0 ? (
        <div className="text-sm text-neutral-500">{emptyMessage}</div>
      ) : (
        <ul aria-label={label} className="flex flex-col gap-3">
          {items.map((post) => (
            <li key={post.id}>
              <PostCard post={post} viewer={viewer} />
            </li>
          ))}
        </ul>
      )}

      <div ref={sentinel} />
      {query.isFetchNextPageError ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm">
          続きを読み込めませんでした。
          <button
            type="button"
            onClick={() => void fetchNextPage()}
            className={buttonClass}
          >
            再試行
          </button>
        </div>
      ) : (
        hasNextPage && (
          <button
            type="button"
            disabled={isFetchingNextPage}
            onClick={() => void fetchNextPage()}
            className={`${buttonClass} disabled:opacity-50`}
          >
            {isFetchingNextPage ? "読み込み中…" : "もっと見る"}
          </button>
        )
      )}
    </div>
  );
}
