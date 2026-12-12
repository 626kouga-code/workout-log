import { beforeEach, describe, expect, it, vi } from "vitest";

const searchUsers = vi.fn();
vi.mock("@/server/users/search-service", () => ({ searchUsers }));

const { GET } = await import("./route");

const ID = "01a21000-8800-7000-8000-000000000000";
const call = (query: string) =>
  GET(new Request(`http://localhost:3000/api/search/users${query}`));

describe("GET /api/search/users", () => {
  beforeEach(() => {
    searchUsers.mockReset().mockResolvedValue({ items: [], nextCursor: null });
  });

  it("検索語（前後の空白を除く）・カーソル・件数をサービスに渡す", async () => {
    const res = await call(
      `?q=${encodeURIComponent("  Taro ")}&cursor=${ID}&limit=5`,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], nextCursor: null });
    expect(searchUsers).toHaveBeenCalledWith("Taro", ID, 5);
  });

  it("検索語がなければ空文字（0 件）で、件数の既定は 20", async () => {
    await call("");
    expect(searchUsers).toHaveBeenCalledWith("", null, 20);
  });

  it("検索語が長すぎる・カーソルの形が違うなら 400", async () => {
    expect((await call(`?q=${"a".repeat(51)}`)).status).toBe(400);
    expect((await call("?q=a&cursor=abc")).status).toBe(400);
    expect(searchUsers).not.toHaveBeenCalled();
  });
});
