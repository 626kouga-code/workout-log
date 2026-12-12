"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toDisplayDate, toJstDate, toJstTime } from "@/lib/date";
import {
  COMMENT_BODY_MAX_LENGTH,
  commentSchema,
} from "@/lib/validation/comment";
import {
  createCommentAction,
  deleteCommentAction,
} from "@/server/posts/reaction-actions";
import type {
  CommentThread,
  CommentView,
} from "@/server/posts/reaction-service";
import type { ViewerStatus } from "./like-button";

/**
 * 投稿詳細のコメント欄（F-61〜F-63）。コメントと返信（1 段）を古い順に並べ、
 * 書く・返信する・自分のコメントを消すことができる。書いたら画面ごと取り直す（Server Action の refresh）。
 */
export function CommentSection({
  postId,
  comments,
  viewer,
}: {
  postId: string;
  comments: CommentThread[];
  viewer: ViewerStatus;
}) {
  // 通知から「#comment-…」付きで来たとき、コメント欄は後から届く（Suspense）ので、
  // ブラウザのアンカー移動が間に合わない。表示されたあとで自分でそこまで移る
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith("#comment-")) return;
    document
      .getElementById(decodeURIComponent(hash.slice(1)))
      ?.scrollIntoView({ block: "start" });
  }, []);

  const count = comments.reduce(
    (sum, thread) =>
      sum +
      (thread.body !== null ? 1 : 0) +
      thread.replies.filter((reply) => reply.body !== null).length,
    0,
  );
  return (
    <section aria-labelledby="comments-heading" className="w-full">
      <h2 id="comments-heading" className="mb-2 font-bold">
        コメント（{count}）
      </h2>
      {comments.length === 0 ? (
        <p className="mb-3 text-sm text-neutral-500">
          まだコメントはありません。
        </p>
      ) : (
        <ul aria-label="コメント" className="mb-3 flex flex-col gap-3">
          {comments.map((thread) => (
            <li key={thread.id}>
              <CommentItem comment={thread} postId={postId} viewer={viewer} />
              {thread.replies.length > 0 && (
                <ul
                  aria-label={`${thread.author?.displayName ?? "削除されたユーザー"}さんのコメントへの返信`}
                  className="mt-2 ml-6 flex flex-col gap-2 border-l-2 border-neutral-200 pl-3"
                >
                  {thread.replies.map((reply) => (
                    <li key={reply.id}>
                      <CommentItem
                        comment={reply}
                        postId={postId}
                        viewer={viewer}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <ComposerOrNotice postId={postId} viewer={viewer} />
    </section>
  );
}

function ComposerOrNotice({
  postId,
  viewer,
}: {
  postId: string;
  viewer: ViewerStatus;
}) {
  if (viewer === "guest") {
    return (
      <p className="text-sm">
        <Link
          href={`/login?next=${encodeURIComponent(`/posts/${postId}`)}`}
          className="text-blue-600 underline"
        >
          ログイン
        </Link>
        するとコメントできます。
      </p>
    );
  }
  if (viewer === "unverified") {
    return (
      <p className="text-sm text-neutral-600">
        コメントするには、メールアドレスの確認が必要です。
      </p>
    );
  }
  return <CommentForm postId={postId} parentId={null} label="コメントを書く" />;
}

function CommentItem({
  comment,
  postId,
  viewer,
}: {
  comment: CommentView;
  postId: string;
  viewer: ViewerStatus;
}) {
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const createdAt = new Date(comment.createdAt);
  const name = comment.author?.displayName ?? "削除されたユーザー";

  if (comment.body === null) {
    return (
      <p className="text-sm text-neutral-500 italic">
        このコメントは削除されました
      </p>
    );
  }

  const remove = () =>
    startTransition(async () => {
      setError(null);
      const result = await deleteCommentAction(comment.id);
      if (!result.ok) setError(result.error.message);
    });

  return (
    <article
      // 通知（#27）から、このコメントへ直接飛べるように
      id={`comment-${comment.id}`}
      aria-label={`${name}さんのコメント`}
      className="flex scroll-mt-4 flex-col gap-1"
    >
      <header className="flex items-baseline gap-2 text-sm">
        <span className="font-bold">{name}</span>
        {comment.author && (
          <span className="text-neutral-500">@{comment.author.handle}</span>
        )}
        <time
          dateTime={comment.createdAt}
          className="ml-auto text-xs text-neutral-500"
        >
          {toDisplayDate(toJstDate(createdAt))} {toJstTime(createdAt)}
        </time>
      </header>
      <p className="text-sm break-words whitespace-pre-wrap">
        {comment.replyToHandle && (
          <span className="mr-1 text-blue-600">@{comment.replyToHandle}</span>
        )}
        {comment.body}
      </p>
      <div className="flex gap-3 text-xs">
        {viewer === "verified" && (
          <button
            type="button"
            onClick={() => setReplying((open) => !open)}
            className="text-neutral-600 hover:underline"
          >
            返信
          </button>
        )}
        {comment.isMine && (
          <button
            type="button"
            onClick={remove}
            disabled={pending}
            className="text-red-600 hover:underline disabled:opacity-50"
          >
            削除
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      {replying && (
        <CommentForm
          postId={postId}
          parentId={comment.id}
          label={`${name}さんへの返信`}
          onDone={() => setReplying(false)}
        />
      )}
    </article>
  );
}

function CommentForm({
  postId,
  parentId,
  label,
  onDone,
}: {
  postId: string;
  parentId: string | null;
  label: string;
  onDone?: () => void;
}) {
  const id = useId();
  // 入力欄の実際の値を読む（画面の準備ができる前に入力された分も失わないように）
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const input = { postId, body: bodyInput.current?.value ?? "", parentId };
    const parsed = commentSchema.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "入力内容を確認してください");
      return;
    }
    startTransition(async () => {
      const result = await createCommentAction(input);
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      if (bodyInput.current) bodyInput.current.value = "";
      onDone?.();
    });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={label}
      className="flex flex-col gap-1"
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        id={id}
        ref={bodyInput}
        name="body"
        defaultValue=""
        rows={2}
        maxLength={COMMENT_BODY_MAX_LENGTH + 20}
        placeholder={parentId ? "返信を書く" : "コメントを書く"}
        className="rounded-lg border border-neutral-300 px-3 py-2 text-base"
      />
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-end rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
      >
        {pending ? "送信中…" : parentId ? "返信する" : "コメントする"}
      </button>
    </form>
  );
}
