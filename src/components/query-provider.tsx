"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

/**
 * 画面の表示後にブラウザから取りに行くデータ（履歴の続き・タイムラインなど）を
 * TanStack Query で扱うための入れ物（docs/07）。
 * QueryClient はブラウザのタブごとに 1 つ作り、再描画で作り直さない。
 */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // サーバーで描いた最初のページを、表示直後に取り直さない
            staleTime: 60_000,
            retry: 1,
          },
        },
      }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
