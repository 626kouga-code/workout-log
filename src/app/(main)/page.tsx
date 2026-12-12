import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Timeline } from "@/components/posts/timeline";
import { SearchBox } from "@/components/users/search-box";
import { PAGE_SIZE } from "@/lib/pagination";
import { getCurrentUser } from "@/server/auth/session";
import { listHomeTimeline } from "@/server/posts/timeline-service";

export const metadata: Metadata = { title: "ホーム" };

/**
 * トップ画面。ログイン中はホームタイムライン（S-02、F-55）：自分とフォロー中のユーザーの投稿。
 * ログインしていなければ全体タイムライン（/explore）へ。
 */
export default function HomePage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <div className="flex w-full items-center justify-between">
        <h1 className="text-xl font-bold">ホーム</h1>
        <Link
          href="/posts/new"
          className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-4 font-bold text-white"
        >
          投稿する
        </Link>
      </div>
      <SearchBox />
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <HomeTimeline />
      </Suspense>
    </main>
  );
}

async function HomeTimeline() {
  const user = await getCurrentUser();
  if (!user) redirect("/explore");
  const initialPage = await listHomeTimeline(user.id, {
    cursor: null,
    limit: PAGE_SIZE,
  });
  return (
    <Timeline
      source={{ scope: "home" }}
      viewer={user.emailVerified ? "verified" : "unverified"}
      initialPage={initialPage}
      emptyMessage={
        <>
          まだ投稿がありません。トレーニングを投稿するか、
          <Link href="/explore" className="text-blue-600 underline">
            みんなの投稿
          </Link>
          を見てみましょう。
        </>
      }
    />
  );
}
