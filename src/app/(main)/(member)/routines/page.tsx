import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/server/auth/session";
import { listRoutines } from "@/server/routines/routine-service";

export const metadata: Metadata = { title: "メニュー" };

/** メニュー一覧（S-15、F-20）。記録トップから開く */
export default function RoutinesPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6">
      <div>
        <Link href="/workouts" className="text-sm text-blue-600 underline">
          ← 記録へ
        </Link>
        <h1 className="mt-2 text-xl font-bold">メニュー</h1>
        <p className="text-sm text-neutral-500">
          よく行うトレーニングを、種目と目標値の組み合わせとして登録できます。
        </p>
      </div>
      <Link
        href="/routines/new"
        className="flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-4 font-bold text-white"
      >
        新しいメニューを作る
      </Link>
      {/* ログイン中のユーザーのメニューを読むため、Suspense で囲む */}
      <Suspense
        fallback={<p className="text-sm text-neutral-500">読み込み中…</p>}
      >
        <RoutineList />
      </Suspense>
    </main>
  );
}

async function RoutineList() {
  const user = await requireUser();
  const routines = await listRoutines(user.id);
  if (routines.length === 0) {
    return (
      <p className="text-sm text-neutral-500">メニューはまだありません。</p>
    );
  }
  return (
    <ul aria-label="メニューの一覧" className="flex flex-col gap-2">
      {routines.map((routine) => (
        <li key={routine.id}>
          <Link
            href={`/routines/${routine.id}`}
            className="flex min-h-11 items-center justify-between rounded-xl border border-neutral-200 bg-white px-4 py-3 hover:bg-neutral-50"
          >
            <span className="font-bold">{routine.name}</span>
            <span className="text-sm text-neutral-500">
              {routine.itemCount} 種目
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
