import { describe, expect, it } from "vitest";
import {
  isCacheablePage,
  offlinePageKey,
  refreshOfflinePages,
} from "./offline-page-cache";
import { OFFLINE_PAGE_CACHE } from "./offline-pages";

const ORIGIN = "https://example.test";

/** Cache Storage の代わり（キャッシュ名 → URL → 本文） */
function fakeCaches(initial: Record<string, Record<string, string>> = {}) {
  const store = new Map<string, Map<string, string>>(
    Object.entries(initial).map(([name, entries]) => [
      name,
      new Map(Object.entries(entries)),
    ]),
  );
  const caches = {
    delete: async (name: string) => store.delete(name),
    open: async (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const entries = store.get(name)!;
      return {
        put: async (key: string, response: Response) => {
          entries.set(key, await response.text());
        },
      };
    },
  } as unknown as CacheStorage;
  const read = (name: string) => Object.fromEntries(store.get(name) ?? []);
  return { caches, read };
}

function redirected(body: string): Response {
  const response = new Response(body);
  Object.defineProperty(response, "redirected", { value: true });
  return response;
}

describe("保存した画面の取り直し（refreshOfflinePages）", () => {
  it("古い版の HTML を今の版に置き換える（キーはクエリなしの URL）", async () => {
    const { caches, read } = fakeCaches({
      [OFFLINE_PAGE_CACHE]: {
        [`${ORIGIN}/workouts/current`]: "古い記録画面",
        [`${ORIGIN}/workouts/summary`]: "古い完了画面",
      },
    });
    await refreshOfflinePages({
      caches,
      origin: ORIGIN,
      fetch: async (path) => new Response(`新しい ${path}`),
    });
    expect(read(OFFLINE_PAGE_CACHE)).toEqual({
      [`${ORIGIN}/workouts/current`]: "新しい /workouts/current",
      [`${ORIGIN}/workouts/summary`]: "新しい /workouts/summary",
    });
  });

  it("取れなかった画面は、古い版も残さない（古い版は動かないため）", async () => {
    const { caches, read } = fakeCaches({
      [OFFLINE_PAGE_CACHE]: {
        [`${ORIGIN}/workouts/current`]: "古い記録画面",
        [`${ORIGIN}/workouts/summary`]: "古い完了画面",
      },
    });
    await refreshOfflinePages({
      caches,
      origin: ORIGIN,
      fetch: async (path) => {
        if (path === "/workouts/current") throw new TypeError("圏外");
        return new Response("エラー", { status: 500 });
      },
    });
    expect(read(OFFLINE_PAGE_CACHE)).toEqual({});
  });

  it("ログイン画面へ飛ばされた応答は保存しない", async () => {
    const { caches, read } = fakeCaches();
    await refreshOfflinePages({
      caches,
      origin: ORIGIN,
      fetch: async (path) =>
        path === "/workouts/current"
          ? redirected("ログイン画面")
          : new Response("完了画面"),
    });
    expect(read(OFFLINE_PAGE_CACHE)).toEqual({
      [`${ORIGIN}/workouts/summary`]: "完了画面",
    });
  });
});

describe("保存のキーと条件", () => {
  it("クエリを外した URL をキーにする", () => {
    expect(offlinePageKey("https://example.test/workouts/summary?id=abc")).toBe(
      "https://example.test/workouts/summary",
    );
    expect(offlinePageKey("/workouts/current", ORIGIN)).toBe(
      `${ORIGIN}/workouts/current`,
    );
  });

  it("成功してリダイレクトされていない応答だけ保存してよい", () => {
    expect(isCacheablePage(new Response("ok"))).toBe(true);
    expect(isCacheablePage(new Response("", { status: 404 }))).toBe(false);
    expect(isCacheablePage(redirected("login"))).toBe(false);
  });
});
