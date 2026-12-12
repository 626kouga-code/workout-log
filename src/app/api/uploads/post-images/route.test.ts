// multipart の本文を Node.js の Request／FormData で作るため、jsdom ではなく Node.js の環境で動かす
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";

const getCurrentUser = vi.fn();
const uploadPostImage = vi.fn();
const purgeUnusedPostImages = vi.fn();
const purgeStorageDeletions = vi.fn();
const after = vi.fn();

vi.mock("next/server", () => ({ after }));
vi.mock("@/server/auth/session", () => ({ getCurrentUser }));
vi.mock("@/server/auth/email-verification", () => ({
  assertEmailVerified: (user: { emailVerified: boolean }) => {
    if (!user.emailVerified) throw new AppError("EMAIL_NOT_VERIFIED");
  },
}));
vi.mock("@/server/images/image-processing", () => ({
  assertImageSize: (bytes: number) => {
    if (bytes > 10 * 1024 * 1024) throw new AppError("PAYLOAD_TOO_LARGE");
  },
}));
vi.mock("@/server/images/post-image-service", () => ({
  uploadPostImage,
  purgeUnusedPostImages,
}));

vi.mock("@/server/storage/storage-deletions", () => ({
  purgeStorageDeletions,
}));

const { POST } = await import("./route");

const URL_ = "http://localhost:3000/api/uploads/post-images";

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

const formWith = (file: Blob | string) => {
  const form = new FormData();
  form.set("file", file);
  return form;
};

const png = () =>
  new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "a.png", {
    type: "image/png",
  });

describe("POST /api/uploads/post-images", () => {
  beforeEach(() => {
    getCurrentUser
      .mockReset()
      .mockResolvedValue({ id: "user-1", emailVerified: true });
    uploadPostImage
      .mockReset()
      .mockResolvedValue({ id: "img-1", width: 640, height: 480 });
    purgeUnusedPostImages.mockReset();
    purgeStorageDeletions.mockReset();
    after.mockReset();
  });

  it("画像を受け取り、一時的な画像 ID を 201 で返し、古い画像と退会の消し残しの掃除を応答のあとに予約する", async () => {
    const res = await POST(request(formWith(png())));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "img-1", width: 640, height: 480 });
    expect(uploadPostImage).toHaveBeenCalledWith("user-1", expect.any(Buffer));
    expect(after).toHaveBeenCalledTimes(1);
    await after.mock.calls[0][0]();
    expect(purgeUnusedPostImages).toHaveBeenCalled();
    expect(purgeStorageDeletions).toHaveBeenCalled();
  });

  it("別のサイトからの送信は 403", async () => {
    const res = await POST(
      request(formWith(png()), { origin: "http://evil.example" }),
    );
    expect(res.status).toBe(403);
    expect(uploadPostImage).not.toHaveBeenCalled();
  });

  it("ログインしていなければ 401、メールアドレスが未確認なら 403", async () => {
    getCurrentUser.mockResolvedValueOnce(null);
    expect((await POST(request(formWith(png())))).status).toBe(401);

    getCurrentUser.mockResolvedValueOnce({
      id: "user-1",
      emailVerified: false,
    });
    const res = await POST(request(formWith(png())));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("EMAIL_NOT_VERIFIED");
    expect(uploadPostImage).not.toHaveBeenCalled();
  });

  it("ファイルがない・空・文字だけなら 400", async () => {
    for (const body of [
      new FormData(),
      formWith(new File([], "empty.png")),
      formWith("text"),
    ]) {
      expect((await POST(request(body))).status).toBe(400);
    }
    expect((await POST(request("not multipart"))).status).toBe(400);
    expect(uploadPostImage).not.toHaveBeenCalled();
  });

  it("本文が大きすぎれば、読む前に 413", async () => {
    const res = await POST(
      request(formWith(png()), { "content-length": String(11 * 1024 * 1024) }),
    );
    expect(res.status).toBe(413);
    expect(uploadPostImage).not.toHaveBeenCalled();
  });

  it("受け付けない画像なら、サービスのエラーをそのまま返す（400）", async () => {
    uploadPostImage.mockRejectedValue(
      new AppError(
        "VALIDATION_ERROR",
        "JPEG・PNG・WebP の画像を選んでください",
      ),
    );
    const res = await POST(request(formWith(png())));
    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toBe(
      "JPEG・PNG・WebP の画像を選んでください",
    );
    expect(after).not.toHaveBeenCalled();
  });
});
