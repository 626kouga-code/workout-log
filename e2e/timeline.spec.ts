import { expect, test, type Browser, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { signUpVerified } from "./helpers/auth";

/** 本文だけの投稿をする。投稿詳細が開いたら完了 */
async function postText(page: Page, body: string): Promise<void> {
  await page.goto("/posts/new");
  const form = page.getByRole("form", { name: "投稿の作成" });
  await form.getByRole("textbox", { name: "本文" }).fill(body);
  await form.getByRole("button", { name: "投稿する" }).click();
  await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/);
}

/** 別のブラウザ（別のユーザー）を用意する */
async function anotherUser(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signUpVerified(page);
  return page;
}

const unique = (label: string) => `${label} ${randomBytes(4).toString("hex")}`;

test("タイムライン：全体には全員の投稿、ホームには自分（とフォロー中）の投稿だけが出る", async ({
  page,
  browser,
}) => {
  test.slow();
  const other = await anotherUser(browser);
  const othersPost = unique("ほかの人の投稿");
  await postText(other, othersPost);

  await signUpVerified(page);

  // ホーム：まだ自分の投稿がなく、フォローもしていないので空
  await page.goto("/");
  await expect(page.getByText(/まだ投稿がありません/)).toBeVisible();
  await expect(page.getByText(othersPost)).toHaveCount(0);

  // 自分が投稿すると、ホームに出る（ほかの人の投稿は出ない）
  const myPost = unique("自分の投稿");
  await postText(page, myPost);
  await page
    .getByRole("navigation", { name: "メイン" })
    .getByRole("link", { name: "ホーム" })
    .click();
  const home = page.getByRole("list", { name: "ホームタイムライン" });
  await expect(home.getByText(myPost)).toBeVisible();
  await expect(home.getByText(othersPost)).toHaveCount(0);

  // 全体：両方出る。投稿を押すと詳細が開く
  await page.goto("/explore");
  const explore = page.getByRole("list", { name: "みんなの投稿" });
  await expect(explore.getByText(othersPost)).toBeVisible();
  await expect(explore.getByText(myPost)).toBeVisible();
  await explore.getByText(othersPost).click();
  await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("article", { name: "投稿" })).toContainText(
    othersPost,
  );
  // 「← 戻る」で、開いたもとの一覧に戻る
  await page.getByRole("button", { name: "← 戻る" }).click();
  await expect(page).toHaveURL("/explore");

  // ログインしていなくても全体は見られる
  const guest = await browser.newPage();
  await guest.goto("/");
  await expect(guest).toHaveURL("/explore");
  await expect(
    guest.getByRole("list", { name: "みんなの投稿" }).getByText(othersPost),
  ).toBeVisible();
  await expect(
    guest.getByRole("link", { name: "ログイン", exact: true }),
  ).toBeVisible();
  await guest.close();
  await other.context().close();
});

test("新着表示：30 秒ごとに確かめ、ほかの人の新しい投稿があれば知らせ、押すと先頭に出す", async ({
  page,
  browser,
}) => {
  test.slow();
  const other = await anotherUser(browser);
  await postText(other, unique("先にあった投稿"));

  await signUpVerified(page);
  // 30 秒ごとの確認を待たずに済むよう、ブラウザの時計を操作できるようにしてから開く
  await page.clock.install();
  await page.goto("/explore");
  const explore = page.getByRole("list", { name: "みんなの投稿" });
  await expect(explore.getByRole("listitem").first()).toBeVisible();

  // 自分の投稿は新着に数えないが、ほかの人の投稿は数える
  const fresh = unique("あとから来た投稿");
  await postText(other, fresh);
  await expect(explore.getByText(fresh)).toHaveCount(0);

  await page.clock.fastForward(31_000);
  const banner = page.getByRole("button", { name: /^新しい投稿があります/ });
  await expect(banner).toBeVisible();
  await banner.click();
  await expect(explore.getByText(fresh)).toBeVisible();
  await expect(banner).toHaveCount(0);
  await other.context().close();
});
