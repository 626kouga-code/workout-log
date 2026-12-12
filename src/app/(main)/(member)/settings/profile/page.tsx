import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AvatarEditor } from "@/components/users/avatar-editor";
import { ProfileForm } from "@/components/users/profile-form";
import { requireUser } from "@/server/auth/session";
import { getProfile } from "@/server/users/profile-service";

export const metadata: Metadata = { title: "プロフィール編集" };

/**
 * プロフィール編集（S-42、F-71）：アイコン（正方形に切り抜く）・表示名・自己紹介。
 * メールアドレスが未確認でも変えられる。
 */
export default function EditProfilePage() {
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
  const profile = await getProfile(user.handle, user.id);
  if (!profile) notFound();
  return (
    <>
      <Link
        href={`/users/${profile.handle}`}
        className="text-sm text-blue-600 underline"
      >
        ← プロフィール
      </Link>
      <h1 className="text-xl font-bold">プロフィール編集</h1>
      <AvatarEditor user={profile} />
      <ProfileForm
        initial={{ displayName: profile.displayName, bio: profile.bio }}
      />
      <Link
        href="/settings/account"
        className="mt-6 text-sm text-red-600 underline"
      >
        退会する
      </Link>
    </>
  );
}
