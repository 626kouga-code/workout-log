"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { applyActionError } from "@/components/form/apply-action-error";
import {
  describedBy,
  Field,
  FormError,
  inputClass,
  SubmitButton,
} from "@/components/form/field";
import {
  targetWeightSchema,
  type TargetWeightData,
  type TargetWeightInput,
} from "@/lib/validation/body-weight";
import { updateTargetWeightAction } from "@/server/body-weights/actions";

/** 目標体重の設定・解除（F-42）。空欄で保存すると解除する */
export function TargetWeightForm({ current }: { current: number | null }) {
  const [saved, setSaved] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TargetWeightInput, unknown, TargetWeightData>({
    resolver: zodResolver(targetWeightSchema),
    defaultValues: {
      targetWeightKg: current === null ? "" : current.toFixed(1),
    },
  });

  const save = async (values: TargetWeightData) => {
    setSaved(null);
    const result = await updateTargetWeightAction(values);
    if (!result.ok) {
      applyActionError(result.error, setError, ["targetWeightKg"]);
      return;
    }
    const value = values.targetWeightKg;
    reset({ targetWeightKg: value === null ? "" : value.toFixed(1) });
    setSaved(
      value === null ? "目標体重を解除しました" : "目標体重を保存しました",
    );
  };

  return (
    <form
      onSubmit={handleSubmit(save)}
      noValidate
      aria-label="目標体重"
      className="flex w-full flex-col gap-3"
    >
      <FormError message={errors.root?.message} />
      <Field
        id="targetWeightKg"
        label="目標体重（kg）"
        hint="空欄で保存すると解除します"
        error={errors.targetWeightKg?.message}
      >
        <input
          id="targetWeightKg"
          inputMode="decimal"
          autoComplete="off"
          className={inputClass(!!errors.targetWeightKg)}
          {...describedBy("targetWeightKg", {
            hint: true,
            error: errors.targetWeightKg?.message,
          })}
          {...register("targetWeightKg")}
        />
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton pending={isSubmitting}>
          {isSubmitting ? "保存しています…" : "目標を保存"}
        </SubmitButton>
        <p role="status" className="text-sm text-green-700">
          {saved}
        </p>
      </div>
    </form>
  );
}
