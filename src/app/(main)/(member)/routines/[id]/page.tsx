import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RoutineEditor } from "@/components/routines/routine-editor";
import { AppError } from "@/lib/errors";
import { isId } from "@/lib/id";
import { requireUser } from "@/server/auth/session";
import { listExercises } from "@/server/exercises/exercise-service";
import {
  getRoutine,
  type RoutineDetail,
} from "@/server/routines/routine-service";

export const metadata: Metadata = { title: "メニューの編集" };

/**
 * メニューの編集（S-16、F-20）。メニュー一覧から開く。
 * 本人のメニューだけ。それ以外は 404。
 */
export default function RoutineEditPage({
  params,
}: PageProps<"/routines/[id]">) {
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
  params: PageProps<"/routines/[id]">["params"];
}) {
  const user = await requireUser();
  const { id } = await params;
  if (!isId(id)) notFound();
  let routine: RoutineDetail;
  try {
    routine = await getRoutine(user.id, id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
  const exercises = await listExercises(user.id);
  // 保存のあとに開き直したとき、前の入力が残らないよう内容で作り直す
  return (
    <RoutineEditor
      key={JSON.stringify(routine)}
      routine={routine}
      exercises={exercises}
    />
  );
}
