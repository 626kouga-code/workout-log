"use client";

/** 画面を読み込み直すボタン（オフライン画面で使う） */
export function ReloadButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700"
    >
      再読み込み
    </button>
  );
}
