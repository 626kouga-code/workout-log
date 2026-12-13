import { OFFLINE_PAGE_CACHE, OFFLINE_PAGES } from "./offline-pages";

/**
 * 圏外でも開けるよう保存しておく画面（記録画面・完了画面）の HTML の扱い。
 * Service Worker（src/app/sw.ts）と画面側（src/client/offline-cache.ts）の両方から使うので、
 * process.env など、片方にしかないものには触れない。
 */

/** 保存するときのキー。クエリ（?id=…）を外した URL にして、どの ID でも同じ HTML を使う */
export function offlinePageKey(url: string, origin?: string): string {
  const parsed = new URL(url, origin);
  return parsed.origin + parsed.pathname;
}

/** 保存してよい応答か。ログイン画面へ飛ばされたとき・エラーのときは保存しない */
export function isCacheablePage(response: Response): boolean {
  return response.ok && !response.redirected;
}

type Deps = {
  caches: CacheStorage;
  fetch: (input: string) => Promise<Response>;
  origin: string;
};

/**
 * 保存してある画面の HTML を、今の版で取り直す（#75）。
 * 新しい版の Service Worker が有効になったとき（activate）に呼ぶ。
 *
 * 古い版の HTML は、もう消えた古い版の JS を読み込もうとして動かないので、先に消してから取り直す。
 * 途中で止まっても（Service Worker が止められた・圏外など）壊れた画面は残らない。
 * 消えた画面を圏外で開くと「オフラインです」の画面になり、次に開いたときに保存し直される。
 */
export async function refreshOfflinePages({
  caches,
  fetch,
  origin,
}: Deps): Promise<void> {
  await caches.delete(OFFLINE_PAGE_CACHE);
  await Promise.all(
    OFFLINE_PAGES.map(async (path) => {
      try {
        const response = await fetch(path);
        if (!isCacheablePage(response)) return;
        const cache = await caches.open(OFFLINE_PAGE_CACHE);
        await cache.put(offlinePageKey(path, origin), response);
      } catch {
        // 圏外など
      }
    }),
  );
}
