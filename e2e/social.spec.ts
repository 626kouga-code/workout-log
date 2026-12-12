import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { signUpVerified } from "./helpers/auth";
import { openPickerAndSearch, openWorkout } from "./helpers/workout";

test("投稿と交流：ワークアウトを添付して画像付きで投稿 → 別のユーザーでフォロー・いいね・コメント → 投稿者に通知と未読バッジが出て、開くと既読になる", async ({
  page,
  browser,
}) => {
  test.slow();
  const author = await signUpVerified(page);

  // ワークアウト（ベンチプレス 60kg×10）を終えて、完了画面から投稿する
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
  await page
    .getByRole("button", { name: "このワークアウトを投稿する" })
    .click();
  const form = page.getByRole("form", { name: "投稿の作成" });
  await form.getByRole("textbox", { name: "本文" }).fill("今日はベンチの日");
  const png = await sharp({
    create: { width: 800, height: 600, channels: 3, background: "#2563eb" },
  })
    .png()
    .toBuffer();
  await form
    .locator('input[type="file"]')
    .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(
    form.getByRole("list", { name: "添付する画像" }).getByRole("img"),
  ).toHaveCount(1);
  await form.getByRole("button", { name: "投稿する" }).click();
  await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/);
  const postUrl = page.url();

  // 別のユーザー：フォロー・いいね・コメント
  const fanPage = await (await browser.newContext()).newPage();
  const fan = await signUpVerified(fanPage);
  await fanPage.goto(`/users/${author.handle}`);
  await fanPage.getByRole("button", { name: "フォローする" }).click();
  await expect(
    fanPage.getByRole("button", { name: "フォローを解除" }),
  ).toBeEnabled();

  await fanPage.goto(postUrl);
  const like = fanPage.getByRole("button", { name: /^いいね \d+ 件$/ });
  await like.click();
  await expect(like).toHaveAccessibleName("いいね 1 件");
  await expect(like).toBeEnabled();
  const commentForm = fanPage.getByRole("form", { name: "コメントを書く" });
  await commentForm.getByRole("textbox").fill("ナイスです！");
  await commentForm.getByRole("button", { name: "コメントする" }).click();
  await expect(
    fanPage.getByRole("list", { name: "コメント", exact: true }),
  ).toContainText("ナイスです！");

  // 投稿者：ナビの通知タブに未読 3
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "メイン" });
  const notificationsTab = nav.getByRole("link", { name: "通知（未読 3 件）" });
  await expect(notificationsTab).toBeVisible();
  await expect(notificationsTab).toContainText("3");

  // 通知一覧：新しい順に 3 件。開いたら既読になり、バッジが消える
  await notificationsTab.click();
  await expect(page).toHaveURL("/notifications");
  const list = page.getByRole("list", { name: "通知" });
  const items = list.getByRole("link");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText(
    `${fan.displayName}さんがあなたの投稿にコメントしました`,
  );
  await expect(items.nth(0)).toContainText("ナイスです！");
  await expect(items.nth(1)).toContainText(
    `${fan.displayName}さんがあなたの投稿にいいねしました`,
  );
  await expect(items.nth(2)).toContainText(
    `${fan.displayName}さんがあなたをフォローしました`,
  );
  await expect(
    nav.getByRole("link", { name: "通知", exact: true }),
  ).toBeVisible();

  // 再読み込みしても未読は 0 のまま（既読が保存されている）
  await page.reload();
  await expect(
    nav.getByRole("link", { name: "通知", exact: true }),
  ).toBeVisible();

  // コメントの通知から、そのコメントの位置へ
  await list.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}#comment-[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("article", { name: `${fan.displayName}さんのコメント` }),
  ).toBeInViewport();
});
