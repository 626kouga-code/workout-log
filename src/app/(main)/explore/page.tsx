import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Timeline } from "@/components/posts/timeline";
import { SearchBox } from "@/components/users/search-box";
import { PAGE_SIZE } from "@/lib/pagination";
import { getCurrentUser } from "@/server/auth/session";
import { listExploreTimeline } from "@/server/posts/timeline-service";

export const metadata: Metadata = { title: "みんなの投稿" };

/** 全体タイムライン（S-01、F-56）：全ユーザーの投稿。ログインしていなくても見られ、未ログインのときのトップ画面 */
export default function ExplorePage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <h1 className="text-xl font-bold">みんなの投稿</h1>
      <SearchBox />
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <GuestLinks />
        <ExploreTimeline />
      </Suspense>
    </main>
  );
}

/** ログインしていなければ、ログイン・新規登録への案内 */
async function GuestLinks() {
  const user = await getCurrentUser();
  if (user) return null;
  return (
    <p className="flex gap-4 text-sm">
      <Link href="/login" className="text-blue-600 underline">
        ログイン
      </Link>
      <Link href="/signup" className="text-blue-600 underline">
        新規登録
      </Link>
    </p>
  );
}

async function ExploreTimeline() {
  // Cookie を読まない画面なので、ビルド時に一覧を固定しないよう、リクエストのたびに取ることを明示する
  await connection();
  const user = await getCurrentUser();
  const initialPage = await listExploreTimeline(
    { cursor: null, limit: PAGE_SIZE },
    user?.id ?? null,
  );
  return (
    <Timeline
      source={{ scope: "explore" }}
      viewer={!user ? "guest" : user.emailVerified ? "verified" : "unverified"}
      initialPage={initialPage}
      emptyMessage="まだ投稿がありません。"
    />
  );
}
