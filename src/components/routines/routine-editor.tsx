"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  formatNumber,
  parseReps,
  parseWeight,
} from "@/client/workouts/set-input";
import { ExercisePicker } from "@/components/exercises/exercise-picker";
import { NumberInput } from "@/components/workouts/set-row";
import type { ActionResult } from "@/lib/action-result";
import type { ExerciseItem, ExerciseKind } from "@/lib/exercise";
import { newId } from "@/lib/id";
import {
  DEFAULT_REST_SECONDS,
  ROUTINE_ITEMS_MAX,
  ROUTINE_NAME_MAX_LENGTH,
  TARGET_SETS_MAX,
} from "@/lib/validation/routine";
import { REST_MAX_SECONDS } from "@/lib/validation/workout-sync";
import { SET_RULES } from "@/lib/workout-set";
import {
  createRoutineAction,
  deleteRoutineAction,
  updateRoutineAction,
} from "@/server/routines/actions";
import type { RoutineDetail } from "@/server/routines/routine-service";

const primaryClass =
  "flex min-h-11 flex-1 items-center justify-center rounded-lg bg-blue-600 px-4 font-bold text-white disabled:opacity-50";
const iconButtonClass =
  "flex size-11 shrink-0 items-center justify-center rounded-lg text-neutral-600 hover:bg-neutral-100 disabled:opacity-30";

type DraftItem = RoutineDetail["items"][number] & {
  /** 画面の中だけで使う、並べ替えても変わらない目印 */
  key: string;
};

type Draft = { name: string; items: DraftItem[] };

const clampInt = (min: number, max: number) => (text: string) => {
  const value = Number(
    text
      .trim()
      .replace(/[０-９]/g, (c) =>
        String.fromCharCode(c.charCodeAt(0) - 0xfee0),
      ),
  );
  if (text.trim() === "" || !Number.isFinite(value)) return null;
  return Math.min(Math.max(Math.round(value), min), max);
};
const parseSets = clampInt(1, TARGET_SETS_MAX);
const parseRest = clampInt(0, REST_MAX_SECONDS);

const usesReps = (kind: ExerciseKind) =>
  SET_RULES[kind].allowed.includes("reps");
const usesWeight = (kind: ExerciseKind) =>
  SET_RULES[kind].allowed.includes("weightKg");

/**
 * メニューの作成・編集（S-16、F-20）。
 * 名前と、種目ごとの目標セット数・回数・重量（任意）・休憩秒数を並び順付きで決める。
 * routine がなければ新しく作る。保存・削除はサーバーで行い、成功したらメニュー一覧へ戻る。
 */
export function RoutineEditor({
  routine,
  exercises,
}: {
  routine?: RoutineDetail;
  exercises: ExerciseItem[];
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => ({
    name: routine?.name ?? "",
    items: (routine?.items ?? []).map((item) => ({ ...item, key: newId() })),
  }));
  // 入力欄を離れた直後に「保存」を押しても、最新の値を送れるようにする
  const draftRef = useRef(draft);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const update = (next: (current: Draft) => Draft) => {
    draftRef.current = next(draftRef.current);
    setDraft(draftRef.current);
    // 項目の番号がずれるので、前の保存のエラーは消す
    setFieldErrors({});
  };

  const changeItem = (key: string, fields: Partial<DraftItem>) =>
    update((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.key === key ? { ...item, ...fields } : item,
      ),
    }));

  const moveItem = (index: number, delta: -1 | 1) =>
    update((current) => {
      const items = [...current.items];
      const [moved] = items.splice(index, 1);
      items.splice(index + delta, 0, moved);
      return { ...current, items };
    });

  const removeItem = (key: string) =>
    update((current) => ({
      ...current,
      items: current.items.filter((item) => item.key !== key),
    }));

  const addItem = (exercise: ExerciseItem) =>
    update((current) => ({
      ...current,
      items: [
        ...current.items,
        {
          key: newId(),
          exerciseId: exercise.id,
          exerciseName: exercise.name,
          kind: exercise.kind,
          targetSets: 3,
          targetReps: usesReps(exercise.kind) ? 10 : null,
          targetWeightKg: null,
          restSeconds: DEFAULT_REST_SECONDS,
        },
      ],
    }));

  const run = async (action: () => Promise<ActionResult<unknown>>) => {
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (result.ok) {
        // 画面を離れても Next.js が隠して残しておく（Activity）ので、
        // 次に「新しいメニュー」を開いたとき前の入力が出ないよう空に戻す
        if (!routine) {
          draftRef.current = { name: "", items: [] };
          setDraft(draftRef.current);
        }
        setConfirmingDelete(false);
        setPending(false);
        router.push("/routines");
        return;
      }
      setError(result.error.message);
      setFieldErrors(result.error.fieldErrors ?? {});
    } catch {
      setError("通信できませんでした。通信できる場所でもう一度お試しください");
    }
    setPending(false);
  };

  const save = () =>
    run(() => {
      const current = draftRef.current;
      const input = {
        name: current.name,
        items: current.items.map((item) => ({
          exerciseId: item.exerciseId,
          targetSets: item.targetSets,
          targetReps: item.targetReps,
          targetWeightKg: item.targetWeightKg,
          restSeconds: item.restSeconds,
        })),
      };
      return routine
        ? updateRoutineAction(routine.id, input)
        : createRoutineAction(input);
    });

  const errorFor = (key: string) => fieldErrors[key]?.[0];
  const full = draft.items.length >= ROUTINE_ITEMS_MAX;

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6">
      <div>
        <Link href="/routines" className="text-sm text-blue-600 underline">
          ← メニュー一覧へ
        </Link>
        <h1 className="mt-2 text-xl font-bold">
          {routine ? "メニューの編集" : "新しいメニュー"}
        </h1>
      </div>

      <label className="flex flex-col gap-1 text-sm">
        メニュー名
        <input
          type="text"
          value={draft.name}
          maxLength={ROUTINE_NAME_MAX_LENGTH}
          placeholder="例：胸の日"
          aria-invalid={errorFor("name") ? true : undefined}
          onChange={(e) =>
            update((current) => ({ ...current, name: e.target.value }))
          }
          className="min-h-11 rounded-lg border border-neutral-300 px-3"
        />
        {errorFor("name") && (
          <span className="text-red-600">{errorFor("name")}</span>
        )}
      </label>

      {draft.items.length === 0 ? (
        <p className="text-sm text-neutral-500">
          種目がありません。「種目を追加」から選んでください。
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {draft.items.map((item, index) => {
            const prefix = `items.${index}`;
            const itemErrors = [
              "exerciseId",
              "targetSets",
              "targetReps",
              "targetWeightKg",
              "restSeconds",
            ]
              .map((field) => errorFor(`${prefix}.${field}`))
              .filter(Boolean);
            return (
              <li
                key={item.key}
                aria-label={`${index + 1}. ${item.exerciseName}`}
                className="rounded-xl border border-neutral-200 bg-white p-3"
              >
                <div className="flex items-center gap-1">
                  <h2 className="flex-1 font-bold">
                    {index + 1}. {item.exerciseName}
                  </h2>
                  <button
                    type="button"
                    aria-label={`${item.exerciseName}を上へ`}
                    disabled={index === 0}
                    onClick={() => moveItem(index, -1)}
                    className={iconButtonClass}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`${item.exerciseName}を下へ`}
                    disabled={index === draft.items.length - 1}
                    onClick={() => moveItem(index, 1)}
                    className={iconButtonClass}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label={`${item.exerciseName}を削除`}
                    onClick={() => removeItem(item.key)}
                    className={`${iconButtonClass} text-red-600 hover:bg-red-50`}
                  >
                    ✕
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-3">
                  <Field label="セット数" unit="セット">
                    <NumberInput
                      label={`${item.exerciseName}のセット数`}
                      unit="セット"
                      value={item.targetSets}
                      parse={parseSets}
                      format={formatNumber}
                      onCommit={(value) =>
                        changeItem(item.key, {
                          targetSets: value ?? item.targetSets,
                        })
                      }
                    />
                  </Field>
                  {usesReps(item.kind) && (
                    <Field label="回数" unit="回">
                      <NumberInput
                        label={`${item.exerciseName}の回数`}
                        unit="回"
                        value={item.targetReps}
                        parse={parseReps}
                        format={formatNumber}
                        onCommit={(value) =>
                          changeItem(item.key, { targetReps: value })
                        }
                      />
                    </Field>
                  )}
                  {usesWeight(item.kind) && (
                    <Field
                      label={item.kind === "WEIGHT" ? "重量" : "加重"}
                      unit="kg・任意"
                    >
                      <NumberInput
                        label={`${item.exerciseName}の${
                          item.kind === "WEIGHT" ? "重量" : "加重"
                        }（kg）`}
                        unit="kg"
                        value={item.targetWeightKg}
                        parse={parseWeight}
                        format={formatNumber}
                        onCommit={(value) =>
                          changeItem(item.key, { targetWeightKg: value })
                        }
                      />
                    </Field>
                  )}
                  <Field label="休憩" unit="秒">
                    <NumberInput
                      label={`${item.exerciseName}の休憩秒数`}
                      unit="秒"
                      value={item.restSeconds}
                      parse={parseRest}
                      format={formatNumber}
                      onCommit={(value) =>
                        changeItem(item.key, {
                          restSeconds: value ?? DEFAULT_REST_SECONDS,
                        })
                      }
                    />
                  </Field>
                </div>
                {itemErrors.map((message) => (
                  <p key={message} className="mt-1 text-sm text-red-600">
                    {message}
                  </p>
                ))}
              </li>
            );
          })}
        </ol>
      )}

      <button
        type="button"
        disabled={full}
        onClick={() => setPickerOpen(true)}
        className="min-h-11 rounded-lg border border-blue-300 font-bold text-blue-600 hover:bg-blue-50 disabled:opacity-50"
      >
        種目を追加
      </button>
      {full && (
        <p className="text-sm text-neutral-500">
          1 つのメニューに入れられる種目は {ROUTINE_ITEMS_MAX} 個までです。
        </p>
      )}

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

      {routine &&
        (confirmingDelete ? (
          <div
            role="group"
            aria-label="削除の確認"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3"
          >
            <span className="flex-1 text-sm">
              このメニューを削除しますか？元に戻せません（これまでの記録は消えません）。
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => deleteRoutineAction(routine.id))}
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
            このメニューを削除
          </button>
        ))}

      <ExercisePicker
        open={pickerOpen}
        exercises={exercises}
        onSelect={addItem}
        onClose={() => setPickerOpen(false)}
      />
    </main>
  );
}

/** 入力欄の上に見出し、下に単位を出す（入力欄自体の aria-label で読み上げる） */
function Field({
  label,
  unit,
  children,
}: {
  label: string;
  unit: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-0.5 text-xs text-neutral-500">
      <span aria-hidden="true">{label}</span>
      {children}
      <span aria-hidden="true">（{unit}）</span>
    </div>
  );
}
