import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const getCurrentUser = vi.fn();
const getPostImageUrl = vi.fn();

vi.mock("@/server/auth/session", () => ({ getCurrentUser }));
vi.mock("@/server/images/post-image-service", () => ({ getPostImageUrl }));

const { GET } = await import("./route");

const ID = "01a21000-8800-7000-8000-000000000000";
const SIGNED =
  "http://localhost:9090/workout-log-local/x/thumb.webp?X-Amz-Signature=abc";

const call = (id: string, query = "") =>
  GET(new Request(`http://localhost:3000/api/images/${id}${query}`), {
    params: Promise.resolve({ id }),
  });

describe("GET /api/images/[id]", () => {
  beforeEach(() => {
    getCurrentUser.mockReset().mockResolvedValue({ id: "user-1" });
    getPostImageUrl.mockReset().mockResolvedValue(SIGNED);
  });

  it("署名付き URL へ 302 で転送する（size=thumb はサムネイル、既定は表示用）", async () => {
    const res = await call(ID, "?size=thumb");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(SIGNED);
    expect(res.headers.get("cache-control")).toBe("private, max-age=300");
    expect(getPostImageUrl).toHaveBeenCalledWith("user-1", ID, "thumb");

    await call(ID);
    expect(getPostImageUrl).toHaveBeenLastCalledWith("user-1", ID, "display");
  });

  it("ログインしていなくても転送する（見られるかはサービスが決める。投稿済みなら見られる）", async () => {
    getCurrentUser.mockResolvedValue(null);
    expect((await call(ID)).status).toBe(302);
    expect(getPostImageUrl).toHaveBeenCalledWith(null, ID, "display");
  });

  it("ID の形でない・見られない画像は 404", async () => {
    expect((await call("abc")).status).toBe(404);
    getPostImageUrl.mockRejectedValue(new AppError("NOT_FOUND"));
    expect((await call(ID)).status).toBe(404);
  });
});
