import type { Metadata } from "next";
import { Suspense } from "react";
import { FollowListView } from "@/components/users/follow-list-view";

export const metadata: Metadata = { title: "フォロワー" };

type Props = PageProps<"/users/[handle]/followers">;

/** フォロワーの一覧（S-41、F-73）。ログインしていなくても見られる */
export default function FollowersPage({ params, searchParams }: Props) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Content params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({ params, searchParams }: Props) {
  const { handle } = await params;
  const { cursor } = await searchParams;
  return (
    <FollowListView
      handle={handle}
      cursor={typeof cursor === "string" ? cursor : null}
      kind="followers"
    />
  );
}
