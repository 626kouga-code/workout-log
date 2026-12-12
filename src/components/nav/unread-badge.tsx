"use client";

import { useQuery } from "@tanstack/react-query";

/** 未読数の TanStack Query のキー。通知一覧で既読にしたら、このキーを更新する */
export const UNREAD_COUNT_QUERY_KEY = ["notifications", "unread-count"];

/** 未読数を確かめる間隔（F-81） */
export const UNREAD_INTERVAL_MS = 60_000;

/** 未ログインなら null（取るのをやめる） */
async function fetchUnreadCount(): Promise<number | null> {
  const res = await fetch("/api/notifications/unread-count", {
    cache: "no-store",
  });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`未読数を取得できませんでした (${res.status})`);
  return ((await res.json()) as { count: number }).count;
}

/**
 * 未読の通知の数。60 秒ごとと、画面に戻ってきたときに取り直す。
 * 未ログインなら null で、それ以上は取らない。
 */
export function useUnreadCount(): number | null {
  const query = useQuery({
    queryKey: UNREAD_COUNT_QUERY_KEY,
    queryFn: fetchUnreadCount,
    refetchInterval: (q) =>
      q.state.data === null ? false : UNREAD_INTERVAL_MS,
    refetchOnWindowFocus: (q) => q.state.data !== null,
    retry: false,
  });
  return query.data ?? null;
}

/** バッジに出す文字（100 以上は「99+」） */
export function badgeText(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** 通知タブのアイコンに重ねる未読数（0 なら出さない）。読み上げはタブの名前のほうに付ける */
export function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      aria-hidden="true"
      className="absolute -top-1.5 -right-2.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[10px] leading-5 font-bold text-white"
    >
      {badgeText(count)}
    </span>
  );
}
