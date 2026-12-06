import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PostComposer } from "@/components/posts/post-composer";
import { isId } from "@/lib/id";
import { requireUser } from "@/server/auth/session";
import { listPostableWorkouts } from "@/server/posts/post-service";

export const metadata: Metadata = { title: "投稿する" };

type Props = PageProps<"/posts/new">;

/**
 * 投稿作成（S-05、F-50〜F-52）。ワークアウト完了画面の「投稿する」からは ?workoutId= 付きで開き、
 * そのワークアウトを添付した状態にする。メールアドレスが未確認なら投稿できない（F-02）。
 */
export default function NewPostPage({ searchParams }: Props) {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <h1 className="text-xl font-bold">投稿する</h1>
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Composer searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Composer({ searchParams }: Pick<Props, "searchParams">) {
  const user = await requireUser();
  if (!user.emailVerified) {
    return (
      <p className="text-sm">
        投稿するには、メールアドレスの確認が必要です。画面上部の案内から確認メールを再送できます。
      </p>
    );
  }

  const workouts = await listPostableWorkouts(user.id);
  const requested = (await searchParams).workoutId;
  const initialWorkoutId =
    typeof requested === "string" &&
    isId(requested) &&
    workouts.some((workout) => workout.id === requested)
      ? requested
      : null;

  return (
    <>
      <PostComposer workouts={workouts} initialWorkoutId={initialWorkoutId} />
      <Link href="/" className="text-sm text-blue-600 underline">
        やめる
      </Link>
    </>
  );
}
