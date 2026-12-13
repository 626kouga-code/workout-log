"use client";

import { useId, useState, useTransition } from "react";
import { saveLocalSettings } from "@/client/settings/settings-store";
import { updateSettingsAction } from "@/server/users/actions";

/**
 * 「記録中に画面を消さない」のスイッチ（S-44）。押したらすぐ切り替えて保存し、失敗したら元に戻す。
 * 保存できたら端末の写しも書き換える（記録画面は圏外でも開くので、端末の写しを見る）。
 */
export function KeepAwakeToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const labelId = useId();
  const descriptionId = useId();

  const toggle = () => {
    const next = !on;
    setOn(next);
    setError(null);
    startTransition(async () => {
      let message: string;
      try {
        const result = await updateSettingsAction({ keepScreenAwake: next });
        if (result.ok) {
          saveLocalSettings({ keepScreenAwake: next });
          return;
        }
        message = result.error.message;
      } catch {
        // 圏外などで送れなかった
        message = "保存できませんでした。通信できる場所でやり直してください";
      }
      setOn(!next);
      setError(message);
    });
  };

  return (
    <div className="flex w-full flex-col gap-1">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col">
          <span id={labelId} className="font-bold">
            記録中に画面を消さない
          </span>
          <span id={descriptionId} className="text-sm text-neutral-600">
            記録画面を開いている間、画面が自動で暗くならないようにします（対応しているブラウザのみ）
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={labelId}
          aria-describedby={descriptionId}
          disabled={pending}
          onClick={toggle}
          className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
            on ? "bg-blue-600" : "bg-neutral-300"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block size-6 rounded-full bg-white shadow transition-transform ${
              on ? "translate-x-7" : "translate-x-1"
            }`}
          />
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
