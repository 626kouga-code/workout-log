import type { Metadata } from "next";
import Link from "next/link";
import { TimerPanel } from "@/components/timer/timer-panel";

export const metadata: Metadata = { title: "タイマー" };

/**
 * タイマー（S-17、F-23）。記録とは関係なく使える休憩タイマー。
 * 状態はブラウザに保存するので、サーバーでは枠だけを作る（ログインは (member) のレイアウトで確かめる）。
 */
export default function TimerPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6">
      <div>
        <Link href="/workouts" className="text-sm text-blue-600 underline">
          ← 記録へ
        </Link>
        <h1 className="mt-2 text-xl font-bold">タイマー</h1>
      </div>
      <TimerPanel />
    </main>
  );
}
