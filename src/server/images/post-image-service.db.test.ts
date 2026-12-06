import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { getObjectBytes } from "@/server/storage/s3";
import {
  DISPLAY_MAX_EDGE,
  MAX_IMAGE_BYTES,
  processImage,
  THUMBNAIL_MAX_EDGE,
} from "./image-processing";
import {
  getPostImageUrl,
  PURGE_BATCH_SIZE,
  purgeUnusedPostImages,
  uploadPostImage,
} from "./post-image-service";

// MySQL と S3Mock（docker compose up -d）を使う結合テスト

/** テスト用の画像を作る（単色） */
function makeImage(
  width: number,
  height: number,
  format: "jpeg" | "png" | "webp" | "gif",
): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: "#3366cc" },
  })
    .toFormat(format)
    .toBuffer();
}

/** スマホの写真のように、Exif（カメラ名・位置情報の代わり）と向き情報（右に 90 度）を付けた JPEG */
function makePhotoWithExif(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: "#cc6633" },
  })
    .jpeg()
    .withExif({ IFD0: { Make: "TestCamera", Model: "Secret Location" } })
    .withMetadata({ orientation: 6 })
    .toBuffer();
}

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

async function createUser(handle: string): Promise<string> {
  const id = newId();
  await db.user.create({
    data: {
      id,
      email: `${handle}@example.com`,
      passwordHash: "x",
      handle,
      displayName: handle,
    },
  });
  return id;
}

/** 画像を付ける先の投稿（中身は問わない） */
async function createPost(userId: string): Promise<string> {
  const id = newId();
  await db.post.create({ data: { id, userId, body: "テスト" } });
  return id;
}

describe("processImage（F-51：形式の判定・Exif の除去・縮小）", () => {
  it.each(["jpeg", "png", "webp"] as const)(
    "%s は受け付け、WebP にする",
    async (format) => {
      const { display, thumbnail } = await processImage(
        await makeImage(300, 200, format),
      );
      for (const image of [display, thumbnail]) {
        expect((await sharp(image.data).metadata()).format).toBe("webp");
      }
    },
  );

  it("GIF・画像でないファイル・途中が壊れたファイルは受け付けない", async () => {
    const jpeg = await makeImage(300, 200, "jpeg");
    for (const input of [
      await makeImage(10, 10, "gif"),
      Buffer.from("これは画像ではありません"),
      jpeg.subarray(0, 200), // 先頭だけ正しい JPEG
    ]) {
      await expectAppError(processImage(input), "VALIDATION_ERROR");
    }
  });

  it("10MB を超えるファイルは、中身を見る前に断る", async () => {
    await expectAppError(
      processImage(Buffer.alloc(MAX_IMAGE_BYTES + 1)),
      "PAYLOAD_TOO_LARGE",
    );
  });

  it("Exif（カメラ名・位置情報など）を消し、向き情報に合わせて回転する", async () => {
    const input = await makePhotoWithExif(400, 200);
    const before = await sharp(input).metadata();
    expect(before.exif).toBeDefined();
    expect(before.orientation).toBe(6);

    const { display, thumbnail } = await processImage(input);
    for (const image of [display, thumbnail]) {
      const after = await sharp(image.data).metadata();
      expect(after.exif).toBeUndefined();
      expect(after.orientation).toBeUndefined();
      // 右に 90 度回して保存するので、縦長になる
      expect(after.width).toBe(200);
      expect(after.height).toBe(400);
    }
    expect(display).toMatchObject({ width: 200, height: 400 });
  });

  it("表示用は長辺 2048px、サムネイルは長辺 640px に縮め、小さい画像は拡大しない", async () => {
    const big = await processImage(await makeImage(4000, 3000, "jpeg"));
    expect(big.display).toMatchObject({
      width: DISPLAY_MAX_EDGE,
      height: 1536,
    });
    expect(big.thumbnail).toMatchObject({
      width: THUMBNAIL_MAX_EDGE,
      height: 480,
    });

    const small = await processImage(await makeImage(300, 200, "png"));
    expect(small.display).toMatchObject({ width: 300, height: 200 });
    expect(small.thumbnail).toMatchObject({ width: 300, height: 200 });
  });
});

describe("uploadPostImage（F-51）", () => {
  it("表示用とサムネイルを S3 に保存し、まだ投稿に使われていない画像として登録する", async () => {
    const userId = await createUser("alice");
    const uploaded = await uploadPostImage(
      userId,
      await makeImage(3000, 1000, "jpeg"),
    );
    expect(uploaded).toMatchObject({ width: 2048, height: 683 });

    const row = await db.postImage.findUniqueOrThrow({
      where: { id: uploaded.id },
    });
    expect(row).toMatchObject({
      userId,
      postId: null,
      originalKey: `post-images/${userId}/${uploaded.id}/display.webp`,
      thumbnailKey: `post-images/${userId}/${uploaded.id}/thumb.webp`,
    });
    const display = await sharp(
      await getObjectBytes(row.originalKey),
    ).metadata();
    const thumb = await sharp(
      await getObjectBytes(row.thumbnailKey),
    ).metadata();
    expect([display.format, display.width]).toEqual(["webp", 2048]);
    expect([thumb.format, thumb.width]).toEqual(["webp", 640]);
  });

  it("受け付けない画像は、何も保存しない", async () => {
    const userId = await createUser("alice");
    await expectAppError(
      uploadPostImage(userId, await makeImage(10, 10, "gif")),
      "VALIDATION_ERROR",
    );
    expect(await db.postImage.count()).toBe(0);
  });
});

describe("purgeUnusedPostImages（24 時間たっても使われなかった画像の削除）", () => {
  const NOW = new Date("2026-12-07T12:00:00.000Z");
  const hoursAgo = (hours: number) =>
    new Date(NOW.getTime() - hours * 60 * 60 * 1000);

  it("投稿に使われず 24 時間を過ぎた画像だけを、DB と S3 から消す", async () => {
    const userId = await createUser("alice");
    const image = await makeImage(100, 100, "jpeg");
    const old = await uploadPostImage(userId, image);
    const recent = await uploadPostImage(userId, image);
    const used = await uploadPostImage(userId, image);
    await db.postImage.update({
      where: { id: old.id },
      data: { createdAt: hoursAgo(25) },
    });
    await db.postImage.update({
      where: { id: recent.id },
      data: { createdAt: hoursAgo(23) },
    });
    await db.postImage.update({
      where: { id: used.id },
      data: { createdAt: hoursAgo(48), postId: await createPost(userId) },
    });
    const oldRow = await db.postImage.findUniqueOrThrow({
      where: { id: old.id },
    });

    expect(await purgeUnusedPostImages(NOW)).toBe(1);
    expect(
      (await db.postImage.findMany({ orderBy: { id: "asc" } })).map(
        (r) => r.id,
      ),
    ).toEqual([recent.id, used.id].sort());
    await expect(getObjectBytes(oldRow.originalKey)).rejects.toThrow();
    await expect(getObjectBytes(oldRow.thumbnailKey)).rejects.toThrow();
  });

  it("1 回に消すのは 50 件まで（古いものから）。全ユーザー分が対象", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    await db.postImage.createMany({
      data: Array.from({ length: PURGE_BATCH_SIZE + 2 }, (_, i) => ({
        id: newId(),
        userId: i % 2 === 0 ? alice : bob,
        originalKey: `missing/${i}/display.webp`,
        thumbnailKey: `missing/${i}/thumb.webp`,
        width: 10,
        height: 10,
        createdAt: hoursAgo(30 + i),
      })),
    });
    expect(await purgeUnusedPostImages(NOW)).toBe(PURGE_BATCH_SIZE);
    expect(await db.postImage.count()).toBe(2);
    expect(await purgeUnusedPostImages(NOW)).toBe(2);
  });
});

describe("getPostImageUrl（表示）", () => {
  it("投稿前の画像は本人だけが見られ、他人・存在しない画像は NOT_FOUND", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const { id } = await uploadPostImage(
      alice,
      await makeImage(100, 100, "png"),
    );

    const url = new URL(await getPostImageUrl(alice, id, "thumb"));
    expect(url.pathname).toMatch(new RegExp(`/${id}/thumb\\.webp$`));
    expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
    // 署名付き URL で、実際に取り出せる
    const response = await fetch(url);
    expect(response.status).toBe(200);

    await expectAppError(getPostImageUrl(bob, id, "thumb"), "NOT_FOUND");
    await expectAppError(getPostImageUrl(null, id, "thumb"), "NOT_FOUND");
    await expectAppError(getPostImageUrl(alice, newId(), "thumb"), "NOT_FOUND");
  });

  it("投稿済みの画像は、ほかのユーザーも未ログインでも見られる", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const { id } = await uploadPostImage(
      alice,
      await makeImage(100, 100, "png"),
    );
    await db.postImage.update({
      where: { id },
      data: { postId: await createPost(alice) },
    });
    const url = await getPostImageUrl(bob, id, "display");
    expect(new URL(url).pathname).toMatch(/\/display\.webp$/);
    const guest = await getPostImageUrl(null, id, "thumb");
    expect(new URL(guest).pathname).toMatch(/\/thumb\.webp$/);
  });
});
