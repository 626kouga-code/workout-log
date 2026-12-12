"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { clearLocalData } from "@/client/workouts/local-db";
import { applyActionError } from "@/components/form/apply-action-error";
import {
  describedBy,
  Field,
  FormError,
  inputClass,
} from "@/components/form/field";
import {
  deleteAccountSchema,
  type DeleteAccountInput,
} from "@/lib/validation/account";
import { deleteAccountAction } from "@/server/users/actions";

/** 退会したあとに移る先（未ログインのトップ） */
export const AFTER_DELETE_PATH = "/explore";

/** 退会（S-46、F-06）のパスワード入力と実行ボタン */
export function DeleteAccountForm({
  navigate = (path: string) => window.location.replace(path),
}: {
  /** テスト用。既定では画面ごと読み込み直して、残った画面の状態も捨てる */
  navigate?: (path: string) => void;
}) {
  // 退会できたあと、移るまでのあいだもボタンを押せないままにする
  const [leaving, setLeaving] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<DeleteAccountInput>({
    resolver: zodResolver(deleteAccountSchema),
    defaultValues: { password: "" },
  });

  const submit = async (values: DeleteAccountInput) => {
    const result = await deleteAccountAction(values);
    if (!result.ok) {
      applyActionError(result.error, setError, ["password"]);
      return;
    }
    setLeaving(true);
    try {
      // 端末に残った記録・送信待ちも捨てる（消したアカウントなので送らない）
      await clearLocalData();
    } finally {
      navigate(AFTER_DELETE_PATH);
    }
  };

  const busy = isSubmitting || leaving;
  return (
    <form
      onSubmit={handleSubmit(submit)}
      noValidate
      aria-label="退会"
      className="flex w-full flex-col gap-4"
    >
      <FormError message={errors.root?.message} />
      <Field id="password" label="パスワード" error={errors.password?.message}>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          className={inputClass(!!errors.password)}
          {...describedBy("password", { error: errors.password?.message })}
          {...register("password")}
        />
      </Field>
      <div>
        <button
          type="submit"
          disabled={busy}
          className="min-h-11 rounded-lg bg-red-600 px-4 font-bold text-white hover:bg-red-700 disabled:opacity-50"
        >
          {busy ? "退会しています…" : "退会する"}
        </button>
      </div>
    </form>
  );
}
