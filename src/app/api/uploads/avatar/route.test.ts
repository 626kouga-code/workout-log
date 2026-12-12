// multipart の本文を Node.js の Request／FormData で作るため、jsdom ではなく Node.js の環境で動かす
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const getCurrentUser = vi.fn();
const uploadAvatar = vi.fn();
const purgeStorageDeletions = vi.fn();
const after = vi.fn();

vi.mock("next/server", () => ({ after }));

vi.mock("@/server/auth/session", () => ({ getCurrentUser }));
vi.mock("@/server/images/image-processing", () => ({
  assertImageSize: (bytes: number) => {
    if (bytes > 10 * 1024 * 1024) throw new AppError("PAYLOAD_TOO_LARGE");
  },
}));
vi.mock("@/server/users/profile-service", () => ({ uploadAvatar }));
vi.mock("@/server/storage/storage-deletions", () => ({
  purgeStorageDeletions,
}));

const { POST } = await import("./route");

const URL_ = "http://localhost:3000/api/uploads/avatar";

function request(
  body: FormData | string | null,
  headers: Record<string, string> = {},
) {
  return new Request(URL_, {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      host: "localhost:3000",
      ...headers,
    },
    body,
  });
}

const png = () =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "a.png", {
    type: "image/png",
  });

const CROP = { x: 0.1, y: 0, size: 0.8 };

/** crop に null を渡すと、範囲を付けない */
function formWith(file: Blob | string | null, crop: unknown = CROP) {
  const form = new FormData();
  if (file !== null) form.set("file", file);
  if (crop !== null)
    form.set("crop", typeof crop === "string" ? crop : JSON.stringify(crop));
  return form;
}

describe("POST /api/uploads/avatar", () => {
  beforeEach(() => {
    getCurrentUser
      .mockReset()
      .mockResolvedValue({ id: "user-1", emailVerified: true });
    uploadAvatar.mockReset().mockResolvedValue("/api/avatars/user-1?v=new");
    purgeStorageDeletions.mockReset();
    after.mockReset();
  });

  it("画像と切り抜く範囲を受け取り、新しいアイコンの URL を返す", async () => {
    const res = await POST(request(formWith(png())));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      avatarUrl: "/api/avatars/user-1?v=new",
    });
    expect(uploadAvatar).toHaveBeenCalledWith(
      "user-1",
      expect.any(Buffer),
      CROP,
    );
    // 退会で消し残した S3 のファイルの掃除を、応答のあとに予約する
    expect(after).toHaveBeenCalledTimes(1);
    await after.mock.calls[0][0]();
    expect(purgeStorageDeletions).toHaveBeenCalled();
  });

  it("メールアドレスが未確認でも変えられる（プロフィール編集は SNS の操作ではない）", async () => {
    getCurrentUser.mockResolvedValue({ id: "user-1", emailVerified: false });
    expect((await POST(request(formWith(png())))).status).toBe(200);
  });

  it("別のサイトからの送信は 403、ログインしていなければ 401", async () => {
    expect(
      (await POST(request(formWith(png()), { origin: "http://evil.example" })))
        .status,
    ).toBe(403);
    getCurrentUser.mockResolvedValueOnce(null);
    expect((await POST(request(formWith(png())))).status).toBe(401);
    expect(uploadAvatar).not.toHaveBeenCalled();
  });

  it("ファイルがない・空、範囲がない・壊れている・はみ出す値なら 400", async () => {
    for (const body of [
      formWith(null),
      formWith(new File([], "empty.png")),
      formWith(png(), null),
      formWith(png(), "{broken"),
      formWith(png(), { x: -0.1, y: 0, size: 1 }),
      formWith(png(), { x: 0, y: 0, size: 0 }),
      formWith(png(), { x: 0, y: 0, size: 1.5 }),
    ]) {
      expect((await POST(request(body))).status).toBe(400);
    }
    expect((await POST(request("not multipart"))).status).toBe(400);
    expect(uploadAvatar).not.toHaveBeenCalled();
  });

  it("本文が大きすぎれば、読む前に 413", async () => {
    const res = await POST(
      request(formWith(png()), { "content-length": String(11 * 1024 * 1024) }),
    );
    expect(res.status).toBe(413);
    expect(uploadAvatar).not.toHaveBeenCalled();
  });
});
