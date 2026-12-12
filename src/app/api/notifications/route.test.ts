import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const getCurrentUser = vi.fn();
const listNotifications = vi.fn();
const countUnread = vi.fn();

vi.mock("@/server/auth/session", () => ({ getCurrentUser }));
vi.mock("@/server/notifications/notification-service", () => ({
  listNotifications,
  countUnread,
}));

const list = await import("./route");
const unread = await import("./unread-count/route");

const ID = "01a21000-8800-7000-8000-000000000000";
const USER = { id: "user-1", emailVerified: true };

beforeEach(() => {
  getCurrentUser.mockReset().mockResolvedValue(USER);
  listNotifications
    .mockReset()
    .mockResolvedValue({ items: [], nextCursor: null });
  countUnread.mockReset().mockResolvedValue(3);
});

describe("GET /api/notifications", () => {
  const call = (query = "") =>
    list.GET(new Request(`http://localhost:3000/api/notifications${query}`));

  it("自分の通知の続きを返す", async () => {
    const res = await call(`?cursor=${ID}&limit=5`);
    expect(res.status).toBe(200);
    expect(listNotifications).toHaveBeenCalledWith(USER, {
      cursor: ID,
      limit: 5,
    });
  });

  it("未ログインは 401、未確認は 403、カーソルの形が違えば 400", async () => {
    getCurrentUser.mockResolvedValueOnce(null);
    expect((await call()).status).toBe(401);

    listNotifications.mockRejectedValueOnce(new AppError("EMAIL_NOT_VERIFIED"));
    expect((await call()).status).toBe(403);

    expect((await call("?cursor=abc")).status).toBe(400);
  });
});

describe("GET /api/notifications/unread-count", () => {
  it("未読数を、使い回させない形で返す", async () => {
    const res = await unread.GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ count: 3 });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("未ログインは 401（画面は取るのをやめる）", async () => {
    getCurrentUser.mockResolvedValueOnce(null);
    expect((await unread.GET()).status).toBe(401);
    expect(countUnread).not.toHaveBeenCalled();
  });
});
