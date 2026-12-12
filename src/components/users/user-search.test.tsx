import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "@/lib/pagination";
import type { FollowListUser } from "@/server/users/follow-service";
import { UserSearch } from "./user-search";

const user = (handle: string): FollowListUser => ({
  id: `id-${handle}`,
  handle,
  displayName: `${handle}さん`,
  avatarUrl: null,
  bio: "",
});

const page = (...handles: string[]): Page<FollowListUser> => ({
  items: handles.map(user),
  nextCursor: null,
});

let fetcher: ReturnType<typeof vi.fn>;

function renderSearch(
  initialQuery = "",
  initialPage: Page<FollowListUser> | null = null,
) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <UserSearch initialQuery={initialQuery} initialPage={initialPage} />
    </QueryClientProvider>,
  );
}

const box = () => screen.getByRole("searchbox", { name: "ユーザーを検索" });

/** 入力欄に文字を入れる（onInput を起こす） */
function type(value: string) {
  fireEvent.input(box(), { target: { value } });
}

const requestedQueries = () =>
  fetcher.mock.calls.map(([url]) =>
    new URL(String(url), "http://localhost").searchParams.get("q"),
  );

beforeEach(() => {
  window.history.replaceState(null, "", "/search");
  fetcher = vi.fn(async () => Response.json(page("taro")));
  vi.stubGlobal("fetch", fetcher);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ユーザー検索（S-43）", () => {
  it("入力が止まると自動で検索し、結果を出して URL の ?q= も変える", async () => {
    renderSearch();
    expect(screen.getByRole("status")).toHaveTextContent(
      "ユーザーID か表示名の一部を入力してください",
    );
    type("ta");
    type(" taro ");
    const results = await screen.findByRole("list", { name: "検索結果" });
    expect(results).toHaveTextContent("taroさん");
    // 続けて入力した分は待ち直すので、送るのは最後の 1 回だけ（前後の空白は除く）
    expect(requestedQueries()).toEqual(["taro"]);
    expect(window.location.search).toBe("?q=taro");
  });

  it("日本語の変換中は検索せず、確定してから検索する", async () => {
    renderSearch();
    fireEvent.compositionStart(box());
    type("たろ");
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(fetcher).not.toHaveBeenCalled();

    type("太郎");
    fireEvent.compositionEnd(box());
    await waitFor(() => expect(requestedQueries()).toEqual(["太郎"]));
  });

  it("見つからなければそう伝える", async () => {
    fetcher.mockImplementation(async () => Response.json(page()));
    renderSearch();
    type("nobody");
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "「nobody」に一致するユーザーは見つかりませんでした",
      ),
    );
  });

  it("URL の ?q= の結果はサーバーから受け取ったものを出し、取り直さない", () => {
    renderSearch("hana", page("hanako"));
    expect(box()).toHaveValue("hana");
    expect(screen.getByRole("list", { name: "検索結果" })).toHaveTextContent(
      "hanakoさん",
    );
    expect(fetcher).not.toHaveBeenCalled();
  });
});
