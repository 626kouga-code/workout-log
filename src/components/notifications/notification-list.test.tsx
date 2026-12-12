import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNREAD_COUNT_QUERY_KEY } from "@/components/nav/unread-badge";
import type { NotificationView } from "@/server/notifications/notification-service";
import { NotificationList, notificationHref } from "./notification-list";

const markNotificationsReadAction = vi.fn();
vi.mock("@/server/notifications/actions", () => ({
  markNotificationsReadAction: () => markNotificationsReadAction(),
}));

const actor = {
  id: "u1",
  handle: "fan",
  displayName: "ファン",
  avatarUrl: null,
};

const n = (
  id: string,
  type: NotificationView["type"],
  read: boolean,
  extra: Partial<NotificationView> = {},
): NotificationView => ({
  id,
  type,
  actor,
  postId: type === "FOLLOW" ? null : "p1",
  commentId: type === "COMMENT" || type === "REPLY" ? "c1" : null,
  excerpt: null,
  createdAt: "2026-12-12T03:00:00.000Z",
  read,
  ...extra,
});

function renderList(items: NotificationView[]) {
  const client = new QueryClient();
  client.setQueryData(
    UNREAD_COUNT_QUERY_KEY,
    items.filter((i) => !i.read).length,
  );
  render(
    <QueryClientProvider client={client}>
      <NotificationList initialPage={{ items, nextCursor: null }} />
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => {
  markNotificationsReadAction
    .mockReset()
    .mockResolvedValue({ ok: true, data: { count: 1 } });
});

describe("通知一覧（S-30）", () => {
  it("種類ごとの文と、押したときの行き先", () => {
    renderList([
      n("4", "FOLLOW", true),
      n("3", "REPLY", true, { excerpt: "ありがとう" }),
      n("2", "COMMENT", true, { excerpt: "ナイス！" }),
      n("1", "LIKE", true, { excerpt: "胸の日" }),
    ]);
    const links = within(
      screen.getByRole("list", { name: "通知" }),
    ).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      expect.stringContaining("ファンさんがあなたをフォローしました"),
      expect.stringContaining(
        "ファンさんがあなたのコメントに返信しましたありがとう",
      ),
      expect.stringContaining(
        "ファンさんがあなたの投稿にコメントしましたナイス！",
      ),
      expect.stringContaining("ファンさんがあなたの投稿にいいねしました胸の日"),
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/users/fan",
      "/posts/p1#comment-c1",
      "/posts/p1#comment-c1",
      "/posts/p1",
    ]);
  });

  it("未読があれば開いたときに既読にし、ナビの未読数を 0 にする（強調はそのまま）", async () => {
    const client = renderList([n("2", "LIKE", false), n("1", "FOLLOW", true)]);
    await waitFor(() => expect(markNotificationsReadAction).toHaveBeenCalled());
    await waitFor(() =>
      expect(client.getQueryData(UNREAD_COUNT_QUERY_KEY)).toBe(0),
    );
    const [unread, read] = screen.getAllByRole("link");
    expect(unread).toHaveTextContent("未読：");
    expect(read).not.toHaveTextContent("未読：");
  });

  it("未読がなければ既読にしに行かない", () => {
    renderList([n("1", "LIKE", true)]);
    expect(markNotificationsReadAction).not.toHaveBeenCalled();
  });

  it("通知が 1 件もなければ案内を出す", () => {
    renderList([]);
    expect(screen.getByText("まだ通知はありません。")).toBeInTheDocument();
  });

  it("投稿が消えた通知は、操作した人のプロフィールへ", () => {
    expect(notificationHref(n("1", "LIKE", true, { postId: null }))).toBe(
      "/users/fan",
    );
  });
});
