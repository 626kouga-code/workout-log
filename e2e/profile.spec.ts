import { expect, test, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { signUp, signUpVerified } from "./helpers/auth";

const unique = (label: string) => `${label} ${randomBytes(4).toString("hex")}`;

/** 本文だけの投稿をして、その URL を返す */
async function postText(page: Page, body: string): Promise<string> {
  await page.goto("/posts/new");
  const form = page.getByRole("form", { name: "投稿の作成" });
  await form.getByRole("textbox", { name: "本文" }).fill(body);
  await form.getByRole("button", { name: "投稿する" }).click();
  await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/);
  return page.url();
}

const followerCount = (page: Page) =>
  page.getByRole("main").getByRole("link", { name: /\d+ フォロワー/ });

test("プロフィール編集：アイコンを切り抜いて保存し、表示名・自己紹介を変えると、プロフィールに出る（未確認でもできる）", async ({
  page,
}) => {
  test.slow();
  const user = await signUp(page);

  // タブの「プロフィール」は自分のプロフィールへ
  await page.goto("/profile");
  await expect(page).toHaveURL(`/users/${user.handle}`);
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { level: 1, name: user.displayName }),
  ).toBeVisible();
  await expect(main.getByText("総トレーニング日数")).toBeVisible();
  await expect(main).toContainText("まだ投稿がありません。");

  await main.getByRole("link", { name: "プロフィールを編集" }).click();
  await expect(page).toHaveURL("/settings/profile");

  // アイコン：横長の画像を選び、位置を動かして保存
  const photo = await sharp({
    create: { width: 900, height: 600, channels: 3, background: "#cc6633" },
  })
    .png()
    .toBuffer();
  await page.getByLabel("画像を選ぶ").setInputFiles({
    name: "photo.png",
    mimeType: "image/png",
    buffer: photo,
  });
  const cropArea = page.getByRole("group", { name: /切り抜く範囲/ });
  await expect(cropArea).toBeVisible();
  await cropArea.focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("button", { name: "アイコンを保存" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "アイコンを変更しました" }),
  ).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("img", { name: "今のアイコン" })).toHaveAttribute(
    "src",
    /^\/api\/avatars\/.+\?v=/,
  );

  // 表示名・自己紹介
  const newName = unique("筋トレ太郎");
  const form = page.getByRole("form", { name: "プロフィール" });
  await form.getByRole("textbox", { name: "表示名" }).fill(newName);
  await form
    .getByRole("textbox", { name: "自己紹介" })
    .fill("週 3 回ジムに通っています");
  await form.getByRole("button", { name: "保存" }).click();
  await expect(form.getByRole("status")).toHaveText(
    "プロフィールを保存しました",
  );

  await page.goto(`/users/${user.handle}`);
  await expect(
    main.getByRole("heading", { level: 1, name: newName }),
  ).toBeVisible();
  await expect(main).toContainText("週 3 回ジムに通っています");
  // アイコンは 400×400 に切り抜かれている（S3 の画像まで読み込める）
  const avatar = main.getByRole("img", { name: `${newName}さんのアイコン` });
  await expect(avatar).toBeVisible();
  await expect
    .poll(() => avatar.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(400);
});

test("フォロー：フォローするとホームに相手の投稿が出て、一覧に並び、解除できる", async ({
  page,
  browser,
}) => {
  test.slow();
  // フォローされる人：投稿しておく
  const author = await signUpVerified(page);
  const body = unique("フォローしてね");
  await postText(page, body);

  // フォローする人
  const fanPage = await (await browser.newContext()).newPage();
  const fan = await signUpVerified(fanPage);
  await fanPage.goto(`/users/${author.handle}`);
  const fanMain = fanPage.getByRole("main");
  await expect(fanMain).toContainText(body);
  await expect(followerCount(fanPage)).toHaveText("0 フォロワー");
  await fanMain.getByRole("button", { name: "フォローする" }).click();
  // 表示はすぐ変わる（楽観的な更新）。送信が終わる（ボタンが押せる状態に戻る）まで待ってから読み直す
  await expect(
    fanMain.getByRole("button", { name: "フォローを解除" }),
  ).toBeEnabled();
  await expect(followerCount(fanPage)).toHaveText("1 フォロワー");
  // 再読み込みしてもフォロー中（保存されている）
  await fanPage.reload();
  await expect(
    fanMain.getByRole("button", { name: "フォローを解除" }),
  ).toBeVisible();

  // ホームタイムラインに、フォローした人の投稿が出る。投稿者の名前からプロフィールへ
  await fanPage.goto("/");
  const home = fanPage.getByRole("list", { name: "ホームタイムライン" });
  await expect(home).toContainText(body, { timeout: 15_000 });
  await home
    .getByRole("link", { name: new RegExp(author.displayName) })
    .first()
    .click();
  await expect(fanPage).toHaveURL(`/users/${author.handle}`);

  // フォロワー一覧・フォロー中の一覧
  await followerCount(fanPage).click();
  await expect(fanPage).toHaveURL(`/users/${author.handle}/followers`);
  await expect(fanPage.getByRole("list", { name: "フォロワー" })).toContainText(
    fan.displayName,
  );
  await fanPage.goto(`/users/${fan.handle}/following`);
  await expect(fanPage.getByRole("list", { name: "フォロー中" })).toContainText(
    author.displayName,
  );

  // 解除
  await fanPage.goto(`/users/${author.handle}`);
  await fanMain.getByRole("button", { name: "フォローを解除" }).click();
  await expect(
    fanMain.getByRole("button", { name: "フォローする" }),
  ).toBeEnabled();
  await expect(followerCount(fanPage)).toHaveText("0 フォロワー");
  await fanPage.reload();
  await expect(
    fanMain.getByRole("button", { name: "フォローする" }),
  ).toBeVisible();
});

test("メール未確認ではフォローできず案内が出る。未ログインでもプロフィールは見られ、フォローはログインへの案内", async ({
  page,
  browser,
}) => {
  test.slow();
  // 見られる側（未確認のままでよい）
  const author = await signUp(page);

  // メール未確認：フォローできず案内が出る
  const unverifiedPage = await (await browser.newContext()).newPage();
  await signUp(unverifiedPage);
  await unverifiedPage.goto(`/users/${author.handle}`);
  const unverifiedMain = unverifiedPage.getByRole("main");
  await unverifiedMain.getByRole("button", { name: "フォローする" }).click();
  await expect(unverifiedMain.getByRole("alert")).toHaveText(
    "フォローするには、メールアドレスの確認が必要です",
  );
  await expect(followerCount(unverifiedPage)).toHaveText("0 フォロワー");

  // 未ログイン：プロフィールは見られ、フォローはログインへの案内
  const guestPage = await (await browser.newContext()).newPage();
  await guestPage.goto(`/users/${author.handle}`);
  const guestMain = guestPage.getByRole("main");
  await expect(
    guestMain.getByRole("heading", { level: 1, name: author.displayName }),
  ).toBeVisible();
  await expect(
    guestMain.getByRole("link", { name: "ログインしてフォロー" }),
  ).toHaveAttribute("href", `/login?next=%2Fusers%2F${author.handle}`);
});
