import { beforeEach, describe, expect, it, vi } from "vitest";

const getCurrentUser = vi.fn();
const listWorkoutHistory = vi.fn();

vi.mock("@/server/auth/session", () => ({ getCurrentUser }));
vi.mock("@/server/workouts/history-service", () => ({ listWorkoutHistory }));

const { GET } = await import("./route");

const ID = "01a21000-8800-7000-8000-000000000000";

const request = (query = "") =>
  new Request(`http://localhost:3000/api/workouts${query}`);

describe("GET /api/workouts", () => {
  beforeEach(() => {
    getCurrentUser.mockReset().mockResolvedValue({ id: "user-1" });
    listWorkoutHistory
      .mockReset()
      .mockResolvedValue({ items: [], nextCursor: null });
  });

  it("ログイン中のユーザーの履歴を、カーソルと絞り込みの条件で返す", async () => {
    const res = await GET(
      request(`?cursor=${ID}&limit=5&exerciseId=${ID}&bodyPart=CHEST`),
    );

    expect(res.status).toBe(200);
    expect(listWorkoutHistory).toHaveBeenCalledWith(
      "user-1",
      { cursor: ID, limit: 5 },
      { exerciseId: ID, bodyPart: "CHEST" },
    );
    expect(await res.json()).toEqual({ items: [], nextCursor: null });
  });

  it("指定がなければ最初のページを絞り込みなしで返す", async () => {
    await GET(request());
    expect(listWorkoutHistory).toHaveBeenCalledWith(
      "user-1",
      { cursor: null, limit: 20 },
      {},
    );
  });

  it("ログインしていなければ 401", async () => {
    getCurrentUser.mockResolvedValue(null);
    const res = await GET(request());
    expect(res.status).toBe(401);
    expect(listWorkoutHistory).not.toHaveBeenCalled();
  });

  it.each([
    ["存在しない部位", "?bodyPart=NECK"],
    ["ID の形でない種目", "?exerciseId=abc"],
    ["ID の形でないカーソル", "?cursor=abc"],
  ])("%s なら 400", async (_, query) => {
    const res = await GET(request(query));
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
    expect(listWorkoutHistory).not.toHaveBeenCalled();
  });
});
