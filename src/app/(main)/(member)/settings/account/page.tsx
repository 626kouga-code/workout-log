import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DeleteAccountForm } from "@/components/users/delete-account-form";
import { getCurrentUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "退会" };

/**
 * 退会（S-46、F-06）：消えるデータの説明と、パスワードの再入力。
 * メールアドレスが未確認でも退会できる（docs/11）。
 */
export default function DeleteAccountPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-6 px-4 py-6">
      <Link href="/settings" className="text-sm text-blue-600 underline">
        ← 設定
      </Link>
      <h1 className="text-xl font-bold">退会</h1>
      <section
        aria-labelledby="delete-account-notice"
        className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm"
      >
        <h2 id="delete-account-notice" className="font-bold text-red-700">
          退会すると、次のデータがすべて削除され、元に戻せません
        </h2>
        <ul className="list-disc pl-5">
          <li>
            アカウント（メールアドレス・ユーザーID・プロフィール・アイコン）
          </li>
          <li>トレーニングの記録・自分の種目・メニュー・体重</li>
          <li>投稿と画像、いいね、コメント</li>
          <li>フォロー・フォロワー、通知</li>
        </ul>
        <p>
          ほかの人の返信が付いたコメントは、本文を消して「削除されたユーザー」として残ります。
          退会したあとは、同じメールアドレス・ユーザーIDで登録し直せます。
        </p>
      </section>
      {/* ログイン中かどうかは Cookie を読むので Suspense の内側で確かめる */}
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  // ログインしていなくてもログイン画面へは飛ばさない（requireUser を使わない）。
  // 退会の Server Action が Cookie を消すと、Next.js がこの画面を作り直す。そこで飛ばすと、
  // フォームが端末のデータを消して全体タイムラインへ移るより先にログイン画面へ移ってしまう。
  // Cookie がなければ proxy がログイン画面へ回すので、ここに来るのはセッションが切れたときだけ。
  const user = await getCurrentUser();
  if (!user) {
    return (
      <p className="text-sm">
        ログインし直してください。{" "}
        <Link
          href="/login?next=%2Fsettings%2Faccount"
          className="text-blue-600 underline"
        >
          ログイン
        </Link>
      </p>
    );
  }
  return (
    <>
      <p className="text-sm">確認のため、パスワードを入力してください。</p>
      <DeleteAccountForm />
    </>
  );
}
