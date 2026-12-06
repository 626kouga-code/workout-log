import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeletePostButton } from "@/components/posts/delete-post-button";
import { PostImages } from "@/components/posts/post-images";
import { WorkoutCard } from "@/components/posts/workout-card";
import { toDisplayDate, toJstDate, toJstTime } from "@/lib/date";
import { AppError } from "@/lib/errors";
import { isId } from "@/lib/id";
import { getCurrentUser } from "@/server/auth/session";
import { getPostDetail, type PostDetail } from "@/server/posts/post-service";

export const metadata: Metadata = { title: "投稿" };

type Props = PageProps<"/posts/[id]">;

/**
 * 投稿詳細（S-06、F-53・F-54）。ログインしていなくても見られる。
 * 本文・画像・添付したワークアウト・投稿者・日時。自分の投稿なら削除できる。
 * いいね・コメント（F-60〜）は #24 で足す。
 */
export default function PostPage({ params }: Props) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-3 px-4 py-6">
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<Props, "params">) {
  const { id } = await params;
  if (!isId(id)) notFound();
  const viewer = await getCurrentUser();
  let post: PostDetail;
  try {
    post = await getPostDetail(id, viewer?.id ?? null);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const createdAt = new Date(post.createdAt);

  return (
    <article aria-label="投稿" className="flex w-full flex-col gap-3">
      <header className="flex items-baseline gap-2">
        <span className="font-bold">{post.author.displayName}</span>
        <span className="text-sm text-neutral-500">@{post.author.handle}</span>
        <time
          dateTime={post.createdAt}
          className="ml-auto text-xs text-neutral-500"
        >
          {toDisplayDate(toJstDate(createdAt))} {toJstTime(createdAt)}
        </time>
      </header>
      {post.body && (
        <p className="break-words whitespace-pre-wrap">{post.body}</p>
      )}
      <PostImages images={post.images} />
      {post.workout && <WorkoutCard workout={post.workout} />}
      {post.isMine && <DeletePostButton postId={post.id} />}
    </article>
  );
}
