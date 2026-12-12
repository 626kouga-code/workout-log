import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { UserSearch } from "@/components/users/user-search";
import { searchQuerySchema } from "@/lib/validation/search";
import { searchUsers } from "@/server/users/search-service";

export const metadata: Metadata = { title: "ユーザー検索" };

type Props = PageProps<"/search">;

/** ユーザー検索（S-43、F-74）。ログインしていなくても使える。?q= があれば、その結果を最初から出す */
export default function SearchPage({ searchParams }: Props) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <h1 className="text-xl font-bold">ユーザー検索</h1>
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Content searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Content({ searchParams }: Pick<Props, "searchParams">) {
  await connection();
  const { q } = await searchParams;
  const parsed = searchQuerySchema.safeParse(typeof q === "string" ? q : "");
  // 長すぎる検索語は画面の部品が案内を出す（ここでは検索しない）
  const query = parsed.success ? parsed.data : String(q ?? "").trim();
  const initialPage =
    parsed.success && query !== "" ? await searchUsers(query, null) : null;
  return <UserSearch initialQuery={query} initialPage={initialPage} />;
}
