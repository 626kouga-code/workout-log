"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { applyActionError } from "@/components/form/apply-action-error";
import {
  describedBy,
  Field,
  FormError,
  inputClass,
  SubmitButton,
} from "@/components/form/field";
import {
  BIO_MAX_LENGTH,
  profileSchema,
  type ProfileData,
  type ProfileInput,
} from "@/lib/validation/profile";
import { updateProfileAction } from "@/server/users/actions";

/** プロフィール編集（S-42、F-71）の表示名・自己紹介 */
export function ProfileForm({ initial }: { initial: ProfileData }) {
  const [saved, setSaved] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ProfileInput, unknown, ProfileData>({
    resolver: zodResolver(profileSchema),
    defaultValues: initial,
  });
  const bio = useWatch({ control, name: "bio" });
  const remaining = BIO_MAX_LENGTH - (bio ?? "").trim().length;

  const save = async (values: ProfileData) => {
    setSaved(null);
    const result = await updateProfileAction(values);
    if (!result.ok) {
      applyActionError(result.error, setError, ["displayName", "bio"]);
      return;
    }
    reset(values);
    setSaved("プロフィールを保存しました");
  };

  return (
    <form
      onSubmit={handleSubmit(save)}
      noValidate
      aria-label="プロフィール"
      className="flex w-full flex-col gap-4"
    >
      <FormError message={errors.root?.message} />
      <Field
        id="displayName"
        label="表示名"
        error={errors.displayName?.message}
      >
        <input
          id="displayName"
          autoComplete="nickname"
          className={inputClass(!!errors.displayName)}
          {...describedBy("displayName", {
            error: errors.displayName?.message,
          })}
          {...register("displayName")}
        />
      </Field>
      <Field
        id="bio"
        label="自己紹介"
        hint={`残り ${remaining} 文字`}
        error={errors.bio?.message}
      >
        <textarea
          id="bio"
          rows={4}
          className={inputClass(!!errors.bio)}
          {...describedBy("bio", { hint: true, error: errors.bio?.message })}
          {...register("bio")}
        />
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton pending={isSubmitting}>
          {isSubmitting ? "保存しています…" : "保存"}
        </SubmitButton>
        <p role="status" className="text-sm text-green-700">
          {saved}
        </p>
      </div>
    </form>
  );
}
