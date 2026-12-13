/// <reference lib="esnext" />
/// <reference lib="webworker" />
import {
  NetworkFirst,
  NetworkOnly,
  Serwist,
  type PrecacheEntry,
  type SerwistGlobalConfig,
} from "serwist";
import {
  isCacheablePage,
  offlinePageKey,
  refreshOfflinePages,
} from "@/lib/offline-page-cache";
import {
  OFFLINE_FALLBACK_PAGE,
  OFFLINE_PAGE_CACHE,
  OFFLINE_PAGES,
} from "@/lib/offline-pages";

/**
 * Service Worker（Serwist）。ブラウザの裏で動き、通信を仲立ちする。
 * - 画面の JS・CSS などの静的ファイルは、最初に開いたときにまとめて保存しておく（事前キャッシュ）
 * - 記録画面・完了画面の HTML は、通信できればサーバーから取って保存し、
 *   圏外（または 3 秒応答がない）ときは保存しておいたものを出す（NetworkFirst）
 * - 新しい版の Service Worker が有効になったら、保存した記録画面・完了画面の HTML を取り直す。
 *   古い版の HTML は、古い版の JS（新しい版の事前キャッシュでは消える）を読み込もうとして動かないため（#75）
 * - それ以外の画面は今まで通りサーバーへ。圏外で取れなかったら、
 *   事前キャッシュした「オフラインです」の画面（/~offline）を代わりに出す（fallbacks）
 * src/app/serwist/[path]/route.ts がこのファイルを /serwist/sw.js にまとめて配る。
 */

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  runtimeCaching: [
    {
      matcher: ({ request, url, sameOrigin }) =>
        sameOrigin &&
        request.method === "GET" &&
        OFFLINE_PAGES.includes(url.pathname) &&
        // 画面内の移動（router.push）で取る RSC のデータは HTML ではないので、保存しない
        !request.headers.has("RSC") &&
        !url.searchParams.has("_rsc"),
      handler: new NetworkFirst({
        cacheName: OFFLINE_PAGE_CACHE,
        networkTimeoutSeconds: 3,
        plugins: [
          {
            // クエリ（?id=…）を外したキーにして、どの ID でも同じ HTML を使う
            cacheKeyWillBeUsed: async ({ request }) =>
              offlinePageKey(request.url),
            // ログイン画面へ飛ばされたときなどは保存しない
            cacheWillUpdate: async ({ response }) =>
              isCacheablePage(response) ? response : null,
          },
        ],
      }),
    },
    {
      // それ以外の画面の移動。保存はしないが、圏外で失敗したときに fallbacks を効かせるために通す
      // （fallbacks は runtimeCaching に書いた経路にしか効かない）
      matcher: ({ request, sameOrigin }) =>
        sameOrigin && request.mode === "navigate",
      handler: new NetworkOnly(),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: OFFLINE_FALLBACK_PAGE,
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();

// 新しい版が有効になったら、保存した画面を今の版で取り直す（Serwist の古い事前キャッシュの掃除とは別に動く）。
// event.waitUntil で待たせない：有効化が終わるまで画面の通信が待たされ、公開直後の最初の画面が遅くなるため。
// 途中で止められても、古い HTML は最初に消しているので壊れた画面は残らない
self.addEventListener("activate", () => {
  void refreshOfflinePages({
    caches,
    fetch: (input) => fetch(input),
    origin: self.location.origin,
  });
});
