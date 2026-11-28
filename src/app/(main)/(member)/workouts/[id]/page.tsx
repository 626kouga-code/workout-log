import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { WorkoutEditor } from "@/components/workouts/workout-editor";
import { AppError } from "@/lib/errors";
import { isId } from "@/lib/id";
import { requireUser } from "@/server/auth/session";
import {
  getWorkoutDetail,
  type WorkoutDetail,
} from "@/server/workouts/edit-service";

export const metadata: Metadata = { title: "ワークアウトの編集" };

/**
 * ワークアウトの詳細・編集（S-18、F-14）。履歴リストから開く。
 * 本人の終了済みのものだけ。それ以外は 404。
 */
export default function WorkoutEditPage({
  params,
}: PageProps<"/workouts/[id]">) {
  return (
    <Suspense
      fallback={
        <p className="px-4 py-6 text-sm text-neutral-500">読み込み中…</p>
      }
    >
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({
  params,
}: {
  params: PageProps<"/workouts/[id]">["params"];
}) {
  const user = await requireUser();
  const { id } = await params;
  if (!isId(id)) notFound();
  let workout: WorkoutDetail;
  try {
    workout = await getWorkoutDetail(user.id, id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  // 保存のあとに開き直したとき、前の入力が残らないよう ID と更新内容で作り直す
  return <WorkoutEditor key={JSON.stringify(workout)} workout={workout} />;
}
