import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { LogoutButton } from "@/components/auth/logout-button";
import { KeepAwakeToggle } from "@/components/settings/keep-awake-toggle";
import { requireUser } from "@/server/auth/session";
import { getSettings } from "@/server/users/settings-service";

export const metadata: Metadata = { title: "設定" };

/**
 * 設定（S-44、F-03）：プロフィール編集・退会への導線、画面スリープ防止の切り替え、ログアウト。
 * 自分のプロフィール（S-40）の右上の歯車から開く。メールアドレスが未確認でも使える。
 */
export default function SettingsPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-6 px-4 py-6">
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <Content />
      </Suspense>
    </main>
  );
}

async function Content() {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  return (
    <>
      <Link
        href={`/users/${user.handle}`}
        className="text-sm text-blue-600 underline"
      >
        ← プロフィール
      </Link>
      <h1 className="text-xl font-bold">設定</h1>
      <Section title="アカウント">
        <Link
          href="/settings/profile"
          className="flex min-h-11 items-center text-blue-600 underline"
        >
          プロフィールを編集
        </Link>
      </Section>

      <Section title="記録">
        <KeepAwakeToggle initial={settings.keepScreenAwake} />
      </Section>

      <Section title="ログアウト・退会">
        <LogoutButton />
        <Link
          href="/settings/account"
          className="flex min-h-11 items-center text-sm text-red-600 underline"
        >
          退会する
        </Link>
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex w-full flex-col items-start gap-3 border-t border-neutral-200 pt-4">
      <h2 className="text-sm font-bold text-neutral-500">{title}</h2>
      {children}
    </section>
  );
}
