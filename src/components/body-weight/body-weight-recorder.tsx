"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { applyActionError } from "@/components/form/apply-action-error";
import {
  describedBy,
  Field,
  FormError,
  inputClass,
  SubmitButton,
} from "@/components/form/field";
import { toDisplayDate } from "@/lib/date";
import {
  bodyWeightSchema,
  type BodyWeightData,
  type BodyWeightInput,
} from "@/lib/validation/body-weight";
import {
  deleteBodyWeightAction,
  upsertBodyWeightAction,
} from "@/server/body-weights/actions";
import type { BodyWeightRecord } from "@/server/body-weights/body-weight-service";

const FIELDS = ["measuredOn", "weightKg", "bodyFatPct"] as const;

const blank = (today: string): BodyWeightInput => ({
  measuredOn: today,
  weightKg: "",
  bodyFatPct: "",
});

/**
 * 体重の記録（F-40）：入力フォームと、期間内の記録の一覧（修正・削除）。
 * 一覧の「修正」でフォームにその日の値を入れるため、1 つの部品にまとめる。
 * フォームと一覧の間に、サーバーで描いたグラフ（children）を挟む。
 */
export function BodyWeightRecorder({
  today,
  records,
  children,
}: {
  /** 日本時間の今日（フォームの日付の既定値と上限） */
  today: string;
  records: BodyWeightRecord[];
  children: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<BodyWeightInput, unknown, BodyWeightData>({
    resolver: zodResolver(bodyWeightSchema),
    defaultValues: blank(today),
  });

  const submit = handleSubmit(async (values) => {
    setSaved(null);
    const result = await upsertBodyWeightAction(values);
    if (!result.ok) {
      applyActionError(result.error, setError, FIELDS);
      return;
    }
    reset(blank(today));
    setSaved(`${toDisplayDate(values.measuredOn)}の体重を記録しました`);
  });

  const edit = (record: BodyWeightRecord) => {
    setSaved(null);
    reset({
      measuredOn: record.measuredOn,
      weightKg: String(record.weightKg),
      bodyFatPct: record.bodyFatPct === null ? "" : String(record.bodyFatPct),
    });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setFocus("weightKg");
  };

  return (
    <>
      <form
        ref={formRef}
        onSubmit={submit}
        noValidate
        aria-label="体重の記録"
        className="flex w-full flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-4"
      >
        <FormError message={errors.root?.message} />
        <Field
          id="measuredOn"
          label="日付"
          hint="同じ日に記録すると上書きします"
          error={errors.measuredOn?.message}
        >
          <input
            id="measuredOn"
            type="date"
            max={today}
            className={inputClass(!!errors.measuredOn)}
            {...describedBy("measuredOn", {
              hint: true,
              error: errors.measuredOn?.message,
            })}
            {...register("measuredOn")}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field
            id="weightKg"
            label="体重（kg）"
            error={errors.weightKg?.message}
          >
            <input
              id="weightKg"
              inputMode="decimal"
              autoComplete="off"
              placeholder="60.0"
              className={inputClass(!!errors.weightKg)}
              {...describedBy("weightKg", { error: errors.weightKg?.message })}
              {...register("weightKg")}
            />
          </Field>
          <Field
            id="bodyFatPct"
            label="体脂肪率（%・任意）"
            error={errors.bodyFatPct?.message}
          >
            <input
              id="bodyFatPct"
              inputMode="decimal"
              autoComplete="off"
              placeholder="15.0"
              className={inputClass(!!errors.bodyFatPct)}
              {...describedBy("bodyFatPct", {
                error: errors.bodyFatPct?.message,
              })}
              {...register("bodyFatPct")}
            />
          </Field>
        </div>
        <div className="flex items-center gap-3">
          <SubmitButton pending={isSubmitting}>
            {isSubmitting ? "記録しています…" : "記録する"}
          </SubmitButton>
          <p role="status" className="text-sm text-green-700">
            {saved}
          </p>
        </div>
      </form>
      {children}
      <section aria-labelledby="body-records-heading" className="w-full">
        <h2 id="body-records-heading" className="mb-2 font-bold">
          記録
        </h2>
        {records.length === 0 ? (
          <p className="text-sm text-neutral-500">
            この期間の記録はありません。
          </p>
        ) : (
          <ul aria-label="体重の記録の一覧" className="flex flex-col gap-1">
            {records.map((record) => (
              <RecordRow key={record.id} record={record} onEdit={edit} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function RecordRow({
  record,
  onEdit,
}: {
  record: BodyWeightRecord;
  onEdit: (record: BodyWeightRecord) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const date = toDisplayDate(record.measuredOn);

  const remove = () =>
    startTransition(async () => {
      const result = await deleteBodyWeightAction(record.id);
      if (!result.ok) setError(result.error.message);
    });

  return (
    <li className="flex flex-col gap-1 border-b border-neutral-100 py-2 text-sm">
      <div className="flex items-center gap-3">
        <span className="w-24 text-neutral-500">{date}</span>
        <span className="font-bold">{record.weightKg.toFixed(1)}kg</span>
        <span className="text-neutral-500">
          {record.bodyFatPct === null ? "" : `${record.bodyFatPct.toFixed(1)}%`}
        </span>
        <span className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => onEdit(record)}
            aria-label={`${date}の記録を修正`}
            className="min-h-9 rounded-lg border border-neutral-300 px-3 hover:bg-neutral-100"
          >
            修正
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            aria-label={`${date}の記録を削除`}
            className="min-h-9 rounded-lg border border-neutral-300 px-3 text-red-600 hover:bg-red-50"
          >
            削除
          </button>
        </span>
      </div>
      {confirming && (
        <div
          role="group"
          aria-label={`${date}の記録の削除の確認`}
          className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2"
        >
          <span className="flex-1">この記録を削除しますか？</span>
          <button
            type="button"
            onClick={remove}
            disabled={pending}
            className="min-h-9 rounded-lg bg-red-600 px-3 font-bold text-white disabled:opacity-50"
          >
            削除する
          </button>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="min-h-9 rounded-lg border border-neutral-300 bg-white px-3"
          >
            やめる
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </li>
  );
}
