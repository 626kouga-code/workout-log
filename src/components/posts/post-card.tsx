import Link from "next/link";
import { toDisplayDate, toJstDate, toJstTime } from "@/lib/date";
import type { TimelinePost } from "@/server/posts/timeline-service";
import { WorkoutCard } from "./workout-card";

/**
 * タイムラインの投稿 1 件（F-55・F-56）。投稿者・日時・本文・画像のサムネイル・ワークアウトの簡易カード。
 * 全体が投稿詳細へのリンク（画像の拡大・自己ベスト・削除は詳細で）。
 */
export function PostCard({ post }: { post: TimelinePost }) {
  const createdAt = new Date(post.createdAt);
  const columns = post.images.length === 1 ? "grid-cols-1" : "grid-cols-2";
  return (
    <article
      aria-labelledby={`post-${post.id}-author`}
      className="rounded-xl border border-neutral-200 bg-white"
    >
      <Link
        href={`/posts/${post.id}`}
        className="flex flex-col gap-2 px-4 py-3 hover:bg-neutral-50"
      >
        <header className="flex items-baseline gap-2">
          <span id={`post-${post.id}-author`} className="font-bold">
            {post.author.displayName}
          </span>
          <span className="truncate text-sm text-neutral-500">
            @{post.author.handle}
          </span>
          <time
            dateTime={post.createdAt}
            className="ml-auto shrink-0 text-xs text-neutral-500"
          >
            {toDisplayDate(toJstDate(createdAt))} {toJstTime(createdAt)}
          </time>
        </header>
        {post.body && (
          <p className="line-clamp-6 break-words whitespace-pre-wrap">
            {post.body}
          </p>
        )}
        {post.images.length > 0 && (
          <div className={`grid ${columns} gap-1`}>
            {post.images.map((image, index) => (
              // eslint-disable-next-line @next/next/no-img-element -- 署名付き URL へ転送する画像は next/image の最適化を通さない
              <img
                key={image.id}
                src={`/api/images/${image.id}?size=thumb`}
                alt={`画像${index + 1}`}
                width={image.width}
                height={image.height}
                loading="lazy"
                className={`w-full rounded-lg bg-neutral-100 object-cover ${
                  post.images.length === 1 ? "max-h-80" : "aspect-square"
                }`}
              />
            ))}
          </div>
        )}
        {post.workout && <WorkoutCard workout={post.workout} />}
      </Link>
    </article>
  );
}
