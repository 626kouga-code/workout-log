import Link from "next/link";
import { toDisplayDate, toJstDate, toJstTime } from "@/lib/date";
import type { TimelinePost } from "@/server/posts/timeline-service";
import { AuthorLink } from "@/components/users/author-link";
import { LikeButton, type ViewerStatus } from "./like-button";
import { WorkoutCard } from "./workout-card";

/**
 * タイムラインの投稿 1 件（F-55・F-56）。投稿者・日時・本文・画像のサムネイル・ワークアウトの簡易カード。
 * 投稿者（アイコン・名前）はプロフィールへ、本文の部分は投稿詳細へのリンク（画像の拡大・自己ベスト・コメントを書く・削除は詳細で）。
 * リンクの中にリンクを入れられないので、投稿者の段と本文の段を分ける。
 * 下の段に、いいね（押せる）とコメント数。ボタンをリンクの中に入れないよう分ける。
 */
export function PostCard({
  post,
  viewer,
}: {
  post: TimelinePost;
  viewer: ViewerStatus;
}) {
  const createdAt = new Date(post.createdAt);
  const columns = post.images.length === 1 ? "grid-cols-1" : "grid-cols-2";
  return (
    <article
      aria-labelledby={`post-${post.id}-author`}
      className="rounded-xl border border-neutral-200 bg-white"
    >
      <header className="flex items-center gap-2 px-4 pt-3">
        <AuthorLink author={post.author} nameId={`post-${post.id}-author`} />
        <Link
          href={`/posts/${post.id}`}
          className="ml-auto shrink-0 text-xs text-neutral-500 hover:underline"
        >
          <time dateTime={post.createdAt}>
            {toDisplayDate(toJstDate(createdAt))} {toJstTime(createdAt)}
          </time>
        </Link>
      </header>
      <Link
        href={`/posts/${post.id}`}
        className="flex flex-col gap-2 px-4 pt-2 pb-3 hover:bg-neutral-50"
      >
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
      <footer className="flex items-center gap-2 border-t border-neutral-100 px-2 py-1">
        <LikeButton
          // 取り直してサーバーの数が変わったら、表示もそれに合わせる
          key={`${post.reactions.likeCount}-${post.reactions.likedByMe}`}
          postId={post.id}
          initialCount={post.reactions.likeCount}
          initialLiked={post.reactions.likedByMe}
          viewer={viewer}
        />
        <Link
          href={`/posts/${post.id}#comments-heading`}
          aria-label={`コメント ${post.reactions.commentCount} 件`}
          className="inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-sm text-neutral-600 hover:bg-neutral-100"
        >
          <span aria-hidden="true">💬</span>
          <span className="tabular-nums">{post.reactions.commentCount}</span>
        </Link>
      </footer>
    </article>
  );
}
