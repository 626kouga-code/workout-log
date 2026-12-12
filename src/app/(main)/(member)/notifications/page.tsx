import type { Metadata } from "next";
import { Suspense } from "react";
import { NotificationList } from "@/components/notifications/notification-list";
import { PAGE_SIZE } from "@/lib/pagination";
import { requireUser } from "@/server/auth/session";
import { listNotifications } from "@/server/notifications/notification-service";

export const metadata: Metadata = { title: "通知" };

/**
 * 通知（S-30、F-80・F-81）：自分の投稿へのいいね・コメント、自分のコメントへの返信、フォロー。
 * 開いたら未読をまとめて既読にする。メールアドレスを確認するまでは見られない。
 */
export default function NotificationsPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-start gap-4 px-4 py-6">
      <h1 className="text-xl font-bold">通知</h1>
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
  if (!user.emailVerified) {
    return (
      <p className="text-sm text-neutral-600">
        メールアドレスを確認すると、いいね・コメント・フォローの通知を見られます。
      </p>
    );
  }
  const initialPage = await listNotifications(user, {
    cursor: null,
    limit: PAGE_SIZE,
  });
  return <NotificationList initialPage={initialPage} />;
}
