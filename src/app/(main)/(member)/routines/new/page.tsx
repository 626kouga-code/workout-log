import type { Metadata } from "next";
import { Suspense } from "react";
import { RoutineEditor } from "@/components/routines/routine-editor";
import { requireUser } from "@/server/auth/session";
import { listExercises } from "@/server/exercises/exercise-service";

export const metadata: Metadata = { title: "新しいメニュー" };

/** メニューの作成（S-16 の新規作成、F-20） */
export default function NewRoutinePage() {
  return (
    <Suspense
      fallback={
        <p className="px-4 py-6 text-sm text-neutral-500">読み込み中…</p>
      }
    >
      <Editor />
    </Suspense>
  );
}

async function Editor() {
  const user = await requireUser();
  const exercises = await listExercises(user.id);
  return <RoutineEditor exercises={exercises} />;
}
