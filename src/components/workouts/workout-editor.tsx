"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { forgetLocalWorkout } from "@/client/workouts/actions";
import { HISTORY_QUERY_KEY } from "@/client/workouts/history-query";
import { FIELDS_BY_KIND, NumberInput } from "@/components/workouts/set-row";
import { toJstTime } from "@/lib/date";
import { NOTE_MAX_LENGTH } from "@/lib/validation/workout-sync";
import type { SetFields } from "@/lib/workout-set";
import { durationMinutes } from "@/lib/workout-stats";
import {
  deleteWorkoutAction,
  updateWorkoutAction,
} from "@/server/workouts/actions";
import type { WorkoutDetail } from "@/server/workouts/edit-service";

const primaryClass =
  "flex min-h-11 flex-1 items-center justify-center rounded-lg bg-blue-600 px-4 font-bold text-white disabled:opacity-50";
const smallButtonClass =
  "flex min-h-11 shrink-0 items-center justify-center rounded-lg px-3 text-sm text-red-600 hover:bg-red-50";

/**
 * 終了済みのワークアウトの詳細・編集（S-18、F-14）。
 * 実施日・メモ・セットの値を直し、セット・種目・ワークアウトを消せる。
 * 保存・削除はサーバーで行う（通信が必要）。成功したら記録トップへ戻る。
 */
export function WorkoutEditor({ workout }: { workout: WorkoutDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(workout);
  // 入力欄を離れた直後に「保存」を押しても、最新の値を送れるようにする
  const draftRef = useRef(draft);
  const update = (next: (current: WorkoutDetail) => WorkoutDetail) => {
    draftRef.current = next(draftRef.current);
    setDraft(draftRef.current);
  };
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const done = async () => {
    // 端末に同じワークアウトが残っていれば消し、履歴リストを取り直す
    await forgetLocalWorkout(workout.id).catch(() => undefined);
    await queryClient.invalidateQueries({ queryKey: HISTORY_QUERY_KEY });
    router.push("/workouts");
  };

  const run = async (action: () => ReturnType<typeof deleteWorkoutAction>) => {
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (result.ok) {
        await done();
        return;
      }
      setError(result.error.message);
    } catch {
      setError("通信できませんでした。通信できる場所でもう一度お試しください");
    }
    setPending(false);
  };

  const save = () =>
    run(() => {
      const current = draftRef.current;
      return updateWorkoutAction(workout.id, {
        performedOn: current.performedOn,
        note: current.note,
        exercises: current.exercises.map((exercise) => ({
          id: exercise.id,
          sets: exercise.sets.map((set) => ({
            id: set.id,
            weightKg: set.weightKg,
            reps: set.reps,
            durationSeconds: set.durationSeconds,
            distanceM: set.distanceM,
          })),
        })),
      });
    });

  const changeSet = (setId: string, fields: Partial<SetFields>) =>
    update((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.map((set) =>
          set.id === setId ? { ...set, ...fields } : set,
        ),
      })),
    }));

  const removeSet = (setId: string) =>
    update((current) => ({
      ...current,
      exercises: current.exercises.map((exercise) => ({
        ...exercise,
        sets: exercise.sets.filter((set) => set.id !== setId),
      })),
    }));

  const removeExercise = (exerciseId: string) =>
    update((current) => ({
      ...current,
      exercises: current.exercises.filter((e) => e.id !== exerciseId),
    }));

  const minutes = durationMinutes(workout.startedAt, workout.finishedAt);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6">
      <div>
        <Link href="/workouts" className="text-sm text-blue-600 underline">
          記録トップへ戻る
        </Link>
        <h1 className="mt-2 text-xl font-bold">ワークアウトの編集</h1>
        <p className="text-sm text-neutral-500">
          {toJstTime(new Date(workout.startedAt))} 〜{" "}
          {toJstTime(new Date(workout.finishedAt))}（{minutes} 分）
        </p>
      </div>

      <label className="flex flex-col gap-1 text-sm">
        実施日
        <input
          type="date"
          value={draft.performedOn}
          onChange={(e) =>
            update((current) => ({ ...current, performedOn: e.target.value }))
          }
          className="min-h-11 rounded-lg border border-neutral-300 px-3"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm">
        メモ
        <textarea
          value={draft.note}
          maxLength={NOTE_MAX_LENGTH}
          rows={3}
          onChange={(e) =>
            update((current) => ({ ...current, note: e.target.value }))
          }
          className="rounded-lg border border-neutral-300 px-3 py-2"
        />
      </label>

      {draft.exercises.length === 0 && (
        <p className="text-sm text-neutral-500">種目がありません。</p>
      )}
      {draft.exercises.map((exercise) => (
        <section
          key={exercise.id}
          aria-label={exercise.name}
          className="rounded-xl border border-neutral-200 bg-white p-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-bold">{exercise.name}</h2>
            <button
              type="button"
              onClick={() => removeExercise(exercise.id)}
              className={smallButtonClass}
            >
              {exercise.name}を削除
            </button>
          </div>
          {exercise.sets.length === 0 ? (
            <p className="mt-2 text-sm text-neutral-500">
              セットがありません。
            </p>
          ) : (
            <ol className="mt-2 flex flex-col gap-1">
              {exercise.sets.map((set, index) => {
                const prefix = `${index + 1}セット目`;
                return (
                  <li
                    key={set.id}
                    className={`flex items-center gap-1 rounded-lg px-1 py-1 ${
                      set.completed ? "bg-green-50" : ""
                    }`}
                  >
                    <span className="w-6 shrink-0 text-center text-sm text-neutral-500">
                      {index + 1}
                    </span>
                    {FIELDS_BY_KIND[exercise.kind].map((spec) => (
                      <label
                        key={spec.field}
                        className="flex items-center gap-1 text-xs text-neutral-500"
                      >
                        <span aria-hidden="true">{spec.heading}</span>
                        <NumberInput
                          label={`${prefix}の${spec.label}`}
                          unit={spec.unit}
                          value={set[spec.field]}
                          parse={spec.parse}
                          format={spec.format}
                          onCommit={(value) =>
                            changeSet(set.id, { [spec.field]: value })
                          }
                        />
                      </label>
                    ))}
                    <span className="ml-auto text-xs text-neutral-500">
                      {set.completed ? "完了" : "未完了"}
                    </span>
                    <button
                      type="button"
                      aria-label={`${exercise.name}の${prefix}を削除`}
                      onClick={() => removeSet(set.id)}
                      className={smallButtonClass}
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      ))}

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={pending}
        onClick={save}
        className={primaryClass}
      >
        保存
      </button>

      {confirmingDelete ? (
        <div
          role="group"
          aria-label="削除の確認"
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3"
        >
          <span className="flex-1 text-sm">
            このワークアウトを削除しますか？元に戻せません。
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => deleteWorkoutAction(workout.id))}
            className="min-h-11 rounded-lg bg-red-600 px-4 font-bold text-white disabled:opacity-50"
          >
            削除する
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDelete(false)}
            className="min-h-11 rounded-lg px-3 hover:bg-neutral-100"
          >
            戻る
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmingDelete(true)}
          className="min-h-11 rounded-lg border border-red-300 font-bold text-red-600 hover:bg-red-50"
        >
          このワークアウトを削除
        </button>
      )}
    </main>
  );
}
