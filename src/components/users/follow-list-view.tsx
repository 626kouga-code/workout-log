import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { HANDLE_PATTERN } from "@/lib/validation/auth";
import { listFollowers, listFollowing } from "@/server/users/follow-service";
import { getProfile } from "@/server/users/profile-service";
import { UserList } from "./user-list";

export type FollowListKind = "following" | "followers";

const TITLES: Record<FollowListKind, string> = {
  following: "フォロー中",
  followers: "フォロワー",
};

/**
 * フォロー・フォロワー一覧（S-41、F-73）の中身。ログインしていなくても見られる。
 * 新しい順に 20 人ずつ。続きは「次のページ」（?cursor=）で開く。
 * <Suspense> の内側で使う。
 */
export async function FollowListView({
  handle,
  cursor,
  kind,
}: {
  handle: string;
  cursor: string | null;
  kind: FollowListKind;
}) {
  if (!HANDLE_PATTERN.test(handle)) notFound();
  await connection();
  const profile = await getProfile(handle, null);
  if (!profile) notFound();
  const page = await (kind === "following" ? listFollowing : listFollowers)(
    profile.handle,
    cursor,
  );
  if (!page) notFound();

  const title = TITLES[kind];
  const other: FollowListKind =
    kind === "following" ? "followers" : "following";
  return (
    <>
      <Link
        href={`/users/${profile.handle}`}
        className="text-sm text-blue-600 underline"
      >
        ← {profile.displayName}さんのプロフィール
      </Link>
      <h1 className="text-xl font-bold">
        {profile.displayName}さんの{title}
      </h1>
      <nav aria-label="一覧の切り替え" className="flex gap-4 text-sm">
        <span aria-current="page" className="font-bold">
          {title}
        </span>
        <Link
          href={`/users/${profile.handle}/${other}`}
          className="text-blue-600 underline"
        >
          {TITLES[other]}
        </Link>
      </nav>

      {page.items.length === 0 ? (
        <p className="text-sm text-neutral-500">
          {kind === "following"
            ? "まだ誰もフォローしていません。"
            : "まだフォロワーはいません。"}
        </p>
      ) : (
        <UserList users={page.items} label={title} />
      )}

      {page.nextCursor && (
        <Link
          href={`/users/${profile.handle}/${kind}?cursor=${encodeURIComponent(page.nextCursor)}`}
          className="flex min-h-11 items-center rounded-lg border border-neutral-300 px-4 text-sm font-bold"
        >
          次のページ
        </Link>
      )}
    </>
  );
}
