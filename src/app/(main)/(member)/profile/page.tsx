import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "プロフィール" };

/** 下のタブの「プロフィール」：自分のプロフィール（/users/[handle]）へ移る */
export default function ProfilePage() {
  return (
    <Suspense fallback={<p className="sr-only">読み込み中</p>}>
      <GoToMyProfile />
    </Suspense>
  );
}

async function GoToMyProfile(): Promise<null> {
  const user = await requireUser();
  redirect(`/users/${user.handle}`);
}
