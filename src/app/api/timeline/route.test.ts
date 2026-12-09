import { beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentUser = vi.fn();
const listHomeTimeline = vi.fn();
const listExploreTimeline = vi.fn();
const countNewPosts = vi.fn();

// 新着件数の共通の処理（src/server/posts/new-count-response.ts）は本物を通すので、server-only だけ外す
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/session", () => ({ getCurrentUser }));
vi.mock("@/server/posts/timeline-service", () => ({
  listHomeTimeline,
  listExploreTimeline,
  countNewPosts,
}));

const home = await import("./home/route");
const explore = await import("./explore/route");
const homeNew = await import("./home/new-count/route");
const exploreNew = await import("./explore/new-count/route");

const ID = "01a21000-8800-7000-8000-000000000000";
const EMPTY = { items: [], nextCursor: null };
const req = (path: string) => new Request(`http://localhost:3000${path}`);

describe("GET /api/timeline/home・/explore（F-55・F-56）", () => {
  beforeEach(() => {
    getCurrentUser.mockReset().mockResolvedValue({ id: "user-1" });
    listHomeTimeline.mockReset().mockResolvedValue(EMPTY);
    listExploreTimeline.mockReset().mockResolvedValue(EMPTY);
  });

  it("ホームは、ログイン中のユーザーのタイムラインをカーソルつきで返す", async () => {
    const res = await home.GET(req(`/api/timeline/home?cursor=${ID}&limit=5`));
    expect(res.status).toBe(200);
    expect(listHomeTimeline).toHaveBeenCalledWith("user-1", {
      cursor: ID,
      limit: 5,
    });
    expect(await res.json()).toEqual(EMPTY);
  });

  it("ホームはログインしていなければ 401", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect((await home.GET(req("/api/timeline/home"))).status).toBe(401);
    expect(listHomeTimeline).not.toHaveBeenCalled();
  });

  it("全体はログインしていなくても見られる", async () => {
    getCurrentUser.mockResolvedValue(null);
    const res = await explore.GET(req("/api/timeline/explore"));
    expect(res.status).toBe(200);
    expect(listExploreTimeline).toHaveBeenCalledWith(
      { cursor: null, limit: 20 },
      null,
    );
  });

  it("カーソルが ID の形でなければ 400", async () => {
    expect((await home.GET(req("/api/timeline/home?cursor=abc"))).status).toBe(
      400,
    );
    expect(
      (await explore.GET(req("/api/timeline/explore?cursor=abc"))).status,
    ).toBe(400);
  });
});

describe("GET /api/timeline/*/new-count（F-57）", () => {
  beforeEach(() => {
    getCurrentUser.mockReset().mockResolvedValue({ id: "user-1" });
    countNewPosts.mockReset().mockResolvedValue(3);
  });

  it("since より新しい投稿の数を返す", async () => {
    const res = await homeNew.GET(
      req(`/api/timeline/home/new-count?since=${ID}`),
    );
    expect(await res.json()).toEqual({ count: 3 });
    expect(countNewPosts).toHaveBeenCalledWith("home", "user-1", ID);
  });

  it("全体は未ログインでも数える（自分の投稿の除外はない）。ホームは 401", async () => {
    getCurrentUser.mockResolvedValue(null);
    const res = await exploreNew.GET(
      req(`/api/timeline/explore/new-count?since=${ID}`),
    );
    expect(res.status).toBe(200);
    expect(countNewPosts).toHaveBeenCalledWith("explore", null, ID);
    expect(
      (await homeNew.GET(req(`/api/timeline/home/new-count?since=${ID}`)))
        .status,
    ).toBe(401);
  });

  it("since がない・ID の形でなければ 400", async () => {
    for (const query of ["", "?since=abc"]) {
      const res = await exploreNew.GET(
        req(`/api/timeline/explore/new-count${query}`),
      );
      expect(res.status).toBe(400);
    }
    expect(countNewPosts).not.toHaveBeenCalled();
  });
});
