"use client";

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import type { Page } from "@/lib/pagination";
import { SEARCH_QUERY_MAX_LENGTH } from "@/lib/validation/search";
import type { FollowListUser } from "@/server/users/follow-service";
import { UserList } from "./user-list";

/** 入力が止まってから検索するまでの時間 */
export const SEARCH_DELAY_MS = 300;

async function fetchUsers(
  query: string,
  cursor: string | null,
): Promise<Page<FollowListUser>> {
  const params = new URLSearchParams({ q: query });
  if (cursor) params.set("cursor", cursor);
  const res = await fetch(`/api/search/users?${params}`);
  if (!res.ok) throw new Error(`検索できませんでした (${res.status})`);
  return res.json();
}

const buttonClass =
  "min-h-11 rounded-lg border border-neutral-300 px-4 text-sm font-bold";

/**
 * ユーザー検索（S-43、F-74）。入力が止まって少したつと自動で検索する（日本語の変換中は待つ）。
 * 検索語は URL（?q=）にも入れるので、再読み込み・共有しても同じ結果になる。
 * 最初の結果（URL の ?q= の分）はサーバーで取って渡す。続きは「もっと見る」。
 */
export function UserSearch({
  initialQuery,
  initialPage,
}: {
  initialQuery: string;
  /** initialQuery の 1 ページ目。検索語が空なら null */
  initialPage: Page<FollowListUser> | null;
}) {
  const id = useId();
  // 入力欄の実際の値を正とする（画面の準備ができる前に入力された分も失わないように）
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [query, setQuery] = useState(initialQuery);

  /** 少し待ってから、入力欄の値で検索する（続けて入力されたら待ち直す） */
  const schedule = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (composing.current) return;
      setQuery(input.current?.value.trim() ?? "");
    }, SEARCH_DELAY_MS);
  };

  useEffect(() => {
    // 準備ができる前に入力されていたら、それで検索する
    if (input.current && input.current.value.trim() !== initialQuery) {
      schedule();
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // 最初に 1 回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // URL の ?q= を検索語に合わせる（履歴は増やさない）
  useEffect(() => {
    const url = query ? `/search?q=${encodeURIComponent(query)}` : "/search";
    if (`${location.pathname}${location.search}` !== url) {
      window.history.replaceState(null, "", url);
    }
  }, [query]);

  const tooLong = query.length > SEARCH_QUERY_MAX_LENGTH;
  const results = useInfiniteQuery({
    queryKey: ["user-search", query],
    queryFn: ({ pageParam }) => fetchUsers(query, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: query !== "" && !tooLong,
    // 次の結果が届くまでは、前の結果を出したままにする（ちらつかないように）
    placeholderData: keepPreviousData,
    // 同じ言葉で検索し直したとき・サーバーから受け取った最初の結果は、しばらく取り直さない
    staleTime: 30_000,
    initialData:
      initialPage && query === initialQuery
        ? { pages: [initialPage], pageParams: [null] }
        : undefined,
  });
  const users = results.data?.pages.flatMap((page) => page.items) ?? [];

  let status = "";
  if (tooLong) {
    status = `検索する言葉は ${SEARCH_QUERY_MAX_LENGTH} 文字以内にしてください`;
  } else if (query === "") {
    status = "ユーザーID か表示名の一部を入力してください";
  } else if (results.isError && !results.data) {
    status = "検索できませんでした。通信を確認してください";
  } else if (
    results.isPlaceholderData ||
    (results.isPending && !results.data)
  ) {
    status = "検索しています…";
  } else if (users.length === 0) {
    status = `「${query}」に一致するユーザーは見つかりませんでした`;
  } else {
    status = `「${query}」の検索結果`;
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <form
        role="search"
        action="/search"
        onSubmit={(event) => {
          // すぐ検索する（画面は移らない）
          event.preventDefault();
          if (timer.current) clearTimeout(timer.current);
          setQuery(input.current?.value.trim() ?? "");
        }}
        className="flex flex-col gap-1"
      >
        <label htmlFor={`${id}-q`} className="text-sm font-medium">
          ユーザーを検索
        </label>
        <input
          id={`${id}-q`}
          ref={input}
          type="search"
          name="q"
          defaultValue={initialQuery}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="ユーザーID・表示名"
          onInput={schedule}
          onCompositionStart={() => (composing.current = true)}
          onCompositionEnd={() => {
            composing.current = false;
            schedule();
          }}
          className="rounded-lg border border-neutral-300 px-3 py-2 text-base"
        />
      </form>

      <p role="status" className="text-sm text-neutral-600">
        {status}
      </p>

      {!tooLong && query !== "" && users.length > 0 && (
        <UserList users={users} label="検索結果" />
      )}

      {!tooLong && query !== "" && results.hasNextPage && (
        <button
          type="button"
          disabled={results.isFetchingNextPage}
          onClick={() => void results.fetchNextPage()}
          className={`${buttonClass} self-start disabled:opacity-50`}
        >
          {results.isFetchingNextPage ? "読み込み中…" : "もっと見る"}
        </button>
      )}
    </div>
  );
}
