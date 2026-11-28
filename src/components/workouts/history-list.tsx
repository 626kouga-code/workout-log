"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { HISTORY_QUERY_KEY } from "@/client/workouts/history-query";
import { onChangesSent, sentRecently } from "@/client/workouts/outbox";
import { weekdayOf } from "@/lib/calendar";
import { toJstTime, toShortDate } from "@/lib/date";
import {
  BODY_PART_LABELS,
  BODY_PARTS,
  type BodyPart,
  type ExerciseItem,
} from "@/lib/exercise";
import type { Page } from "@/lib/pagination";
import type { HistoryFilter } from "@/lib/validation/workout-history";
import type { HistoryItem } from "@/server/workouts/history-service";

type Props = {
  /** サーバーで取った最初のページ（絞り込みなし） */
  initialPage: Page<HistoryItem>;
  /** 絞り込みに使う種目（非表示にした種目も含む） */
  exercises: ExerciseItem[];
};

/** 画面を開く直前のこの時間内に送り終えていたら、念のため取り直す */
const RECENT_SYNC_MS = 5_000;

async function fetchHistory(
  filter: HistoryFilter,
  cursor: string | null,
): Promise<Page<HistoryItem>> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  if (filter.exerciseId) params.set("exerciseId", filter.exerciseId);
  if (filter.bodyPart) params.set("bodyPart", filter.bodyPart);
  const res = await fetch(`/api/workouts?${params}`);
  if (!res.ok) throw new Error(`履歴を取得できませんでした (${res.status})`);
  return res.json();
}

const selectClass =
  "min-h-11 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2 text-sm";
const retryClass =
  "min-h-11 rounded-lg border border-neutral-300 px-4 text-sm font-bold";

/**
 * 記録トップ（S-10）の履歴リスト（F-15）。新しい順に 20 件ずつ、下までスクロールすると続きを読む。
 * 種目・部位で絞り込める。
 */
export function HistoryList({ initialPage, exercises }: Props) {
  const [bodyPart, setBodyPart] = useState<BodyPart | "">("");
  const [exerciseId, setExerciseId] = useState("");
  const filter: HistoryFilter = {
    bodyPart: bodyPart || undefined,
    exerciseId: exerciseId || undefined,
  };
  const unfiltered = !filter.bodyPart && !filter.exerciseId;

  const query = useInfiniteQuery({
    queryKey: [...HISTORY_QUERY_KEY, filter],
    queryFn: ({ pageParam }) => fetchHistory(filter, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    initialData: unfiltered
      ? { pages: [initialPage], pageParams: [null] }
      : undefined,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  // 終えたばかりのワークアウトなど、端末からの送信がこの画面の描画に間に合わなかった分を、
  // 送り終えたら取り直す（カレンダーはサーバーで描くので画面ごと、リストはクエリを）
  const router = useRouter();
  const queryClient = useQueryClient();
  useEffect(() => {
    const refresh = () => {
      router.refresh();
      void queryClient.invalidateQueries({ queryKey: HISTORY_QUERY_KEY });
    };
    // 画面を開く直前に送り終えていた場合も、描画に間に合っていないことがある
    if (sentRecently(RECENT_SYNC_MS)) refresh();
    return onChangesSent(refresh);
  }, [router, queryClient]);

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

  const exerciseOptions = bodyPart
    ? exercises.filter((exercise) => exercise.bodyPart === bodyPart)
    : exercises;
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex gap-2">
        <select
          aria-label="部位で絞り込む"
          value={bodyPart}
          onChange={(e) => {
            setBodyPart(e.target.value as BodyPart | "");
            setExerciseId("");
          }}
          className={selectClass}
        >
          <option value="">すべての部位</option>
          {BODY_PARTS.map((part) => (
            <option key={part} value={part}>
              {BODY_PART_LABELS[part]}
            </option>
          ))}
        </select>
        <select
          aria-label="種目で絞り込む"
          value={exerciseId}
          onChange={(e) => setExerciseId(e.target.value)}
          className={selectClass}
        >
          <option value="">すべての種目</option>
          {exerciseOptions.map((exercise) => (
            <option key={exercise.id} value={exercise.id}>
              {exercise.name}
            </option>
          ))}
        </select>
      </div>

      {query.isPending ? (
        <p className="text-sm text-neutral-500">読み込み中…</p>
      ) : query.isError && items.length === 0 ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm">
          履歴を読み込めませんでした。通信できる場所でもう一度お試しください。
          <button
            type="button"
            onClick={() => void query.refetch()}
            className={retryClass}
          >
            再試行
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-neutral-500">
          {unfiltered
            ? "まだ記録がありません。ワークアウトを始めましょう。"
            : "条件に合う記録がありません。"}
        </p>
      ) : (
        <ul aria-label="履歴" className="flex flex-col gap-2">
          {items.map((item) => (
            <HistoryRow key={item.id} item={item} />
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
            className={retryClass}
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
            className={`${retryClass} disabled:opacity-50`}
          >
            {isFetchingNextPage ? "読み込み中…" : "もっと見る"}
          </button>
        )
      )}
    </div>
  );
}

function HistoryRow({ item }: { item: HistoryItem }) {
  return (
    <li>
      <Link
        href={`/workouts/${item.id}`}
        className="block rounded-xl border border-neutral-200 bg-white px-4 py-3 hover:bg-neutral-50"
      >
        <p className="flex items-baseline gap-2">
          <time dateTime={item.performedOn} className="font-bold">
            {toShortDate(item.performedOn)}（{weekdayOf(item.performedOn)}）
          </time>
          <span className="text-xs text-neutral-500">
            {toJstTime(new Date(item.startedAt))}〜・{item.durationMinutes} 分
          </span>
        </p>
        <p className="mt-1 truncate text-sm">
          {item.exerciseNames.length > 0
            ? item.exerciseNames.join("、")
            : "種目なし"}
        </p>
        <p className="mt-1 text-xs text-neutral-500 tabular-nums">
          {item.completedSetCount} セット・
          {item.volumeKg.toLocaleString("ja-JP")} kg
        </p>
      </Link>
    </li>
  );
}
