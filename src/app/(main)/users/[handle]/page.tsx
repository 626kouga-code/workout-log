import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import type { ViewerStatus } from "@/components/posts/like-button";
import { Timeline } from "@/components/posts/timeline";
import { Avatar } from "@/components/users/avatar";
import { FollowButton } from "@/components/users/follow-button";
import { PAGE_SIZE } from "@/lib/pagination";
import { HANDLE_PATTERN } from "@/lib/validation/auth";
import { getCurrentUser } from "@/server/auth/session";
import { listUserPosts } from "@/server/posts/timeline-service";
import {
  getProfile,
  getProfileStats,
  type Profile,
} from "@/server/users/profile-service";

export const metadata: Metadata = { title: "プロフィール" };

type Props = PageProps<"/users/[handle]">;

/**
 * プロフィール（S-40、F-70・F-72）。ログインしていなくても見られる。
 * アイコン・表示名・ユーザーID・自己紹介、フォロー数・フォロワー数（一覧へ）、実績、投稿一覧。
 * 他人ならフォローボタン、自分ならプロフィール編集への導線。
 */
export default function UserPage({ params }: Props) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<Props, "params">) {
  const { handle } = await params;
  if (!HANDLE_PATTERN.test(handle)) notFound();
  // 未ログインだと Cookie を読まないので、ビルド時に固定しないよう、リクエストのたびに取ることを明示する
  await connection();
  const viewer = await getCurrentUser();
  const profile = await getProfile(handle, viewer?.id ?? null);
  if (!profile) notFound();

  const [stats, initialPage] = await Promise.all([
    getProfileStats(profile.id),
    listUserPosts(
      profile.id,
      { cursor: null, limit: PAGE_SIZE },
      viewer?.id ?? null,
    ),
  ]);
  const status: ViewerStatus = !viewer
    ? "guest"
    : viewer.emailVerified
      ? "verified"
      : "unverified";

  return (
    <>
      <header className="flex w-full items-center gap-4">
        <Avatar
          user={profile}
          size={80}
          alt={`${profile.displayName}さんのアイコン`}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <h1 className="text-xl font-bold break-words">
            {profile.displayName}
          </h1>
          <p className="text-sm text-neutral-500">@{profile.handle}</p>
        </div>
        {profile.isMe && <SettingsLink />}
      </header>
      {profile.bio && (
        <p className="break-words whitespace-pre-wrap">{profile.bio}</p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Link
          href={`/users/${profile.handle}/following`}
          className="text-sm hover:underline"
        >
          <span className="font-bold tabular-nums">
            {profile.followingCount}
          </span>{" "}
          <span className="text-neutral-600">フォロー中</span>
        </Link>
        {profile.isMe ? (
          <FollowerCount profile={profile} />
        ) : (
          <FollowButton
            handle={profile.handle}
            initialFollowing={profile.isFollowing}
            initialFollowerCount={profile.followerCount}
            viewer={status}
          />
        )}
      </div>

      <section aria-labelledby="stats-heading" className="w-full">
        <h2 id="stats-heading" className="sr-only">
          実績
        </h2>
        <dl className="grid grid-cols-2 gap-3">
          <Stat label="総トレーニング日数" value={stats.totalDays} />
          <Stat label="今月のトレーニング日数" value={stats.monthDays} />
        </dl>
      </section>

      {profile.isMe && (
        <Link
          href="/settings/profile"
          className="flex min-h-11 items-center rounded-lg border border-neutral-300 px-4 text-sm font-bold hover:bg-neutral-50"
        >
          プロフィールを編集
        </Link>
      )}

      <section
        aria-labelledby="posts-heading"
        className="flex w-full flex-col gap-3"
      >
        <h2 id="posts-heading" className="font-bold">
          投稿
        </h2>
        <Timeline
          source={{ scope: "user", handle: profile.handle }}
          viewer={status}
          initialPage={initialPage}
          emptyMessage="まだ投稿がありません。"
        />
      </section>
    </>
  );
}

/** 設定（S-44）を開く歯車のアイコン。自分のプロフィールの右上に出す */
function SettingsLink() {
  return (
    <Link
      href="/settings"
      aria-label="設定"
      title="設定"
      className="flex size-11 shrink-0 items-center justify-center self-start rounded-full text-neutral-700 hover:bg-neutral-100"
    >
      <svg
        viewBox="0 0 24 24"
        width="24"
        height="24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    </Link>
  );
}

function FollowerCount({ profile }: { profile: Profile }) {
  return (
    <Link
      href={`/users/${profile.handle}/followers`}
      className="text-sm hover:underline"
    >
      <span className="font-bold tabular-nums">{profile.followerCount}</span>{" "}
      <span className="text-neutral-600">フォロワー</span>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white px-4 py-3">
      <dt className="text-xs text-neutral-500">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">
        {value}
        <span className="ml-1 text-sm font-normal">日</span>
      </dd>
    </div>
  );
}
