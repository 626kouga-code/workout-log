import { createHash } from "node:crypto";
import { createSerwistRoute } from "@serwist/turbopack";
import { OFFLINE_FALLBACK_PAGE } from "@/lib/offline-pages";

type ManifestEntry = {
  url: string;
  revision?: string | null;
  integrity?: string;
  size: number;
};

/**
 * 事前キャッシュの一覧に「オフラインです」の画面を足す。
 * この画面の HTML が読み込む JS・CSS はビルドごとに変わるので、版の名前は
 * ほかの静的ファイルの一覧（URL と版）から作るハッシュにする。
 * 静的ファイルが 1 つでも変われば名前が変わり、ブラウザが HTML を取り直す。
 */
async function addOfflinePage(entries: ManifestEntry[]) {
  const revision = createHash("sha256")
    .update(entries.map((e) => `${e.url} ${e.revision ?? ""}`).join("\n"))
    .digest("hex")
    .slice(0, 16);
  return {
    manifest: [...entries, { url: OFFLINE_FALLBACK_PAGE, revision, size: 0 }],
    warnings: [],
  };
}

/**
 * Service Worker（src/app/sw.ts）をまとめて /serwist/sw.js として配る。
 * ビルド時に静的ファイルの一覧を埋め込むので、事前キャッシュの対象が自動で決まる。
 */
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
  createSerwistRoute({
    swSrc: "src/app/sw.ts",
    // Windows でも動く、ネイティブ版の esbuild でまとめる
    useNativeEsbuild: true,
    manifestTransforms: [addOfflinePage],
  });
