import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const getAvatarSignedUrl = vi.fn();

vi.mock("@/server/users/profile-service", () => ({ getAvatarSignedUrl }));

const { GET } = await import("./route");

const ID = "01a21000-8800-7000-8000-000000000000";
const SIGNED =
  "http://localhost:9090/workout-log-local/avatars/x.webp?X-Amz-Signature=abc";

const call = (userId: string) =>
  GET(new Request(`http://localhost:3000/api/avatars/${userId}?v=1`), {
    params: Promise.resolve({ userId }),
  });

describe("GET /api/avatars/[userId]", () => {
  beforeEach(() => {
    getAvatarSignedUrl.mockReset().mockResolvedValue(SIGNED);
  });

  it("誰でも、署名付き URL へ 302 で転送される", async () => {
    const res = await call(ID);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(SIGNED);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(getAvatarSignedUrl).toHaveBeenCalledWith(ID);
  });

  it("ID の形でない・アイコンが無いユーザーは 404", async () => {
    expect((await call("abc")).status).toBe(404);
    getAvatarSignedUrl.mockRejectedValue(new AppError("NOT_FOUND"));
    expect((await call(ID)).status).toBe(404);
  });
});
