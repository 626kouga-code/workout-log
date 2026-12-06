import { expect, test, type Locator } from "@playwright/test";
import sharp from "sharp";
import { signUp, signUpVerified } from "./helpers/auth";
import { openPickerAndSearch, openWorkout } from "./helpers/workout";

/** 画像が実際に読み込めたか（転送先の署名付き URL から取れたか） */
async function expectImageLoaded(image: Locator) {
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
}

test("投稿：完了画面の「投稿する」から、ワークアウトと画像を付けて投稿し、未ログインでも見られ、削除できる", async ({
  page,
  browser,
}) => {
  test.slow();
  await signUpVerified(page);

  // ベンチプレス 60kg×10 を 1 セット完了して終える
  await openWorkout(page);
  const dialog = await openPickerAndSearch(page, "ベンチプレス");
  await dialog.getByRole("button", { name: /^ベンチプレス/ }).click();
  const bench = page.getByRole("region", { name: "ベンチプレス" });
  await bench
    .getByRole("textbox", { name: "1セット目の重量（kg）" })
    .fill("60");
  await bench.getByRole("textbox", { name: "1セット目の回数" }).fill("10");
  await bench.getByRole("button", { name: "1セット目を完了" }).click();
  await page.getByRole("button", { name: "ワークアウトを終了" }).click();
  await page
    .getByRole("group", { name: "終了の確認" })
    .getByRole("button", { name: "終了する" })
    .click();
  await expect(page).toHaveURL(/\/workouts\/summary\?id=/);

  // 完了画面の「投稿する」で、そのワークアウトを添付した投稿画面が開く
  await page
    .getByRole("button", { name: "このワークアウトを投稿する" })
    .click();
  await expect(page).toHaveURL(/\/posts\/new\?workoutId=[0-9a-f-]{36}$/);
  const form = page.getByRole("form", { name: "投稿の作成" });
  await expect(
    form.getByRole("combobox", { name: "ワークアウトを添付" }),
  ).not.toHaveValue("");

  // 本文と画像 1 枚
  await form.getByRole("textbox", { name: "本文" }).fill("今日はベンチの日");
  const png = await sharp({
    create: { width: 800, height: 600, channels: 3, background: "#2563eb" },
  })
    .png()
    .toBuffer();
  await form
    .locator('input[type="file"]')
    .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expectImageLoaded(
    form.getByRole("list", { name: "添付する画像" }).getByRole("img", {
      name: "画像1",
    }),
  );
  await form.getByRole("button", { name: "投稿する" }).click();

  // 投稿詳細：本文・画像・ワークアウトのカード
  await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/);
  const postUrl = page.url();
  const post = page.getByRole("article", { name: "投稿" });
  await expect(post).toContainText("今日はベンチの日");
  await expectImageLoaded(post.getByRole("img", { name: "画像1" }));
  const card = post.getByRole("region", { name: "添付したワークアウト" });
  await expect(card).toContainText("ベンチプレス 60kg × 10 回");
  await expect(card).toContainText("600 kg");

  // タップで拡大
  await post.getByRole("button", { name: "画像1を拡大" }).click();
  const viewer = page.getByRole("dialog", { name: "画像1" });
  await expectImageLoaded(viewer.getByRole("img"));
  await viewer.getByRole("button", { name: "閉じる" }).click();
  await expect(viewer).toHaveCount(0);

  // ログインしていなくても見られる（画像も）。削除ボタンは出ない
  const guest = await browser.newPage();
  await guest.goto(postUrl);
  const guestPost = guest.getByRole("article", { name: "投稿" });
  await expect(guestPost).toContainText("今日はベンチの日");
  await expectImageLoaded(guestPost.getByRole("img", { name: "画像1" }));
  await expect(
    guestPost.getByRole("button", { name: "投稿を削除" }),
  ).toHaveCount(0);
  await guest.close();

  // 自分の投稿は削除できる（確認つき）
  await post.getByRole("button", { name: "投稿を削除" }).click();
  await post
    .getByRole("group", { name: "投稿の削除の確認" })
    .getByRole("button", { name: "削除する" })
    .click();
  await expect(page).toHaveURL("/");
  await page.goto(postUrl);
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
});

test("メールアドレスが未確認なら、投稿画面で投稿できない", async ({ page }) => {
  await signUp(page);
  await page.goto("/posts/new");
  await expect(
    page.getByText("投稿するには、メールアドレスの確認が必要です。"),
  ).toBeVisible();
  await expect(page.getByRole("form", { name: "投稿の作成" })).toHaveCount(0);
});

test("ログインしていなければ、投稿画面はログイン画面へ移る", async ({
  page,
}) => {
  await page.goto("/posts/new");
  await expect(page).toHaveURL("/login?next=%2Fposts%2Fnew");
});
