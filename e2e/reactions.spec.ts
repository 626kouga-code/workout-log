import { expect, test, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { signUp, signUpVerified, type TestUser } from "./helpers/auth";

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

const likeButton = (page: Page) =>
  page.getByRole("button", { name: /^いいね \d+ 件$/ });

async function comment(page: Page, form: string, body: string) {
  const target = page.getByRole("form", { name: form });
  await target.getByRole("textbox").fill(body);
  await target.getByRole("button", { name: /コメントする|返信する/ }).click();
}

test("いいね・コメント・返信：いいねは二重にならず、返信への返信は @ 付きで並び、返信のあるコメントは「削除されました」と残る", async ({
  page,
  browser,
}) => {
  test.slow();
  // 投稿者
  const author: TestUser = await signUpVerified(page);
  const body = unique("いいねしてね");
  const postUrl = await postText(page, body);

  // 2 人目：いいね（押し直すと取り消し）とコメント
  const fanPage = await (await browser.newContext()).newPage();
  const fan = await signUpVerified(fanPage);
  await fanPage.goto(postUrl);
  await expect(likeButton(fanPage)).toHaveAccessibleName("いいね 0 件");
  await likeButton(fanPage).click();
  await expect(likeButton(fanPage)).toHaveAccessibleName("いいね 1 件");
  await expect(likeButton(fanPage)).toHaveAttribute("aria-pressed", "true");
  // 保存が終わる（ボタンが押せるようになる）のを待つ
  await expect(likeButton(fanPage)).toBeEnabled();
  // 再読み込みしても 1 件のまま（保存されている）
  await fanPage.reload();
  await expect(likeButton(fanPage)).toHaveAccessibleName("いいね 1 件");
  await expect(likeButton(fanPage)).toHaveAttribute("aria-pressed", "true");

  await comment(fanPage, "コメントを書く", "ナイスです！");
  const comments = fanPage.getByRole("list", { name: "コメント", exact: true });
  await expect(comments).toContainText("ナイスです！");
  await expect(
    fanPage.getByRole("heading", { name: "コメント（1）" }),
  ).toBeVisible();

  // 投稿者：コメントに返信 → 2 人目がその返信に返信（@ 付きで同じ段に並ぶ）
  await page.goto(postUrl);
  await page
    .getByRole("article", { name: `${fan.displayName}さんのコメント` })
    .getByRole("button", { name: "返信" })
    .click();
  await comment(page, `${fan.displayName}さんへの返信`, "ありがとう");
  await expect(
    page.getByRole("list", { name: "コメント", exact: true }),
  ).toContainText("ありがとう");

  await fanPage.reload();
  const authorReply = fanPage
    .getByRole("article", { name: `${author.displayName}さんのコメント` })
    .filter({ hasText: "ありがとう" });
  await authorReply.getByRole("button", { name: "返信" }).click();
  await comment(
    fanPage,
    `${author.displayName}さんへの返信`,
    "どういたしまして",
  );
  const replies = fanPage.getByRole("list", {
    name: /さんのコメントへの返信$/,
  });
  await expect(replies.getByRole("listitem")).toHaveCount(2);
  await expect(replies).toContainText(`@${author.handle}どういたしまして`);

  // 2 人目が自分の最初のコメントを消す → 返信があるので「削除されました」と残る
  await fanPage
    .getByRole("article", { name: `${fan.displayName}さんのコメント` })
    .filter({ hasText: "ナイスです！" })
    .getByRole("button", { name: "削除" })
    .click();
  await expect(fanPage.getByText("このコメントは削除されました")).toBeVisible();
  await expect(fanPage.getByText("ナイスです！")).toHaveCount(0);
  await expect(replies.getByRole("listitem")).toHaveCount(2);

  // タイムラインにもいいね数とコメント数が出る
  await fanPage.goto("/explore");
  const card = fanPage.getByRole("listitem").filter({ hasText: body });
  await expect(card.getByRole("button", { name: "いいね 1 件" })).toBeVisible();
  await expect(card.getByRole("link", { name: "コメント 2 件" })).toBeVisible();
  await fanPage.context().close();
});

test("メール未確認ならいいね・コメントできず、未ログインならログインへの案内が出る", async ({
  page,
  browser,
}) => {
  test.slow();
  await signUpVerified(page);
  const postUrl = await postText(page, unique("案内の確認"));

  const unverified = await (await browser.newContext()).newPage();
  await signUp(unverified);
  await unverified.goto(postUrl);
  await likeButton(unverified).click();
  await expect(
    unverified.getByText("いいねするには、メールアドレスの確認が必要です"),
  ).toBeVisible();
  await expect(likeButton(unverified)).toHaveAccessibleName("いいね 0 件");
  await expect(
    unverified.getByText("コメントするには、メールアドレスの確認が必要です。"),
  ).toBeVisible();
  await unverified.context().close();

  const guest = await browser.newPage();
  await guest.goto(postUrl);
  await expect(
    guest.getByRole("link", { name: /ログインするといいねできます/ }),
  ).toBeVisible();
  await expect(guest.getByText("するとコメントできます。")).toBeVisible();
  await guest.close();
});
