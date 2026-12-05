"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  onChangesSent,
  RECENT_SYNC_MS,
  sentRecently,
} from "@/client/workouts/outbox";
import { useAutoSync } from "@/client/workouts/use-auto-sync";

/**
 * 進捗トップ（S-20）はサーバーの記録から描くので、端末に送信待ちの記録があれば送り、
 * 送り終えたら画面を取り直す（終えたばかりのワークアウトを、すぐ集計に入れるため）。
 * 画面には何も出さない。
 */
export function ProgressSync({ userId }: { userId: string }) {
  useAutoSync(userId);
  const router = useRouter();
  useEffect(() => {
    const refresh = () => router.refresh();
    // 画面を開く直前に送り終えていた場合も、描画に間に合っていないことがある
    if (sentRecently(RECENT_SYNC_MS)) refresh();
    return onChangesSent(refresh);
  }, [router]);
  return null;
}
