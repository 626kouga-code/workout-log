import type { Metadata } from "next";
import { ReloadButton } from "@/components/reload-button";
import { RECORD_PAGE } from "@/lib/offline-pages";

export const metadata: Metadata = { title: "オフライン" };

/**
 * 圏外のときに出す画面（docs/03「PWA」）。
 * Service Worker（src/app/sw.ts）がビルド時にこの HTML を保存しておき、
 * 記録画面・完了画面以外を圏外で開いたときに代わりに出す。
 * 保存して使い回すので、ログイン中かどうかなどで中身を変えない（静的な画面にする）。
 */
export default function OfflinePage() {
  return (
    <main className="mt-8 flex flex-col items-start gap-4">
      <h1 className="text-xl font-bold">オフラインです</h1>
      <p className="text-sm text-neutral-700">
        通信できないため、この画面を開けません。電波の届く場所で、もう一度読み込んでください。
      </p>
      <p className="text-sm text-neutral-700">
        記録中のトレーニングは、圏外でも記録画面から続けられます。
      </p>
      <div className="flex flex-wrap gap-3">
        <ReloadButton />
        {/* 記録画面は保存してあるので圏外でも開ける。保存した画面を使うため、ブラウザの移動にする */}
        <a
          href={RECORD_PAGE}
          className="flex min-h-11 items-center rounded-lg border border-neutral-300 px-4 text-sm font-bold hover:bg-neutral-50"
        >
          記録画面を開く
        </a>
      </div>
    </main>
  );
}
