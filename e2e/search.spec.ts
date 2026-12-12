import { expect, test } from "@playwright/test";
import { signUp } from "./helpers/auth";

test("ユーザー検索：未ログインでも、みんなの投稿の検索欄から大文字で探してプロフィールを開ける。検索画面では入力すると自動で結果が出る", async ({
  page,
  browser,
}) => {
  test.slow();
  // 探される人（ユーザーID は u_ + 乱数 10 文字）
  const target = await signUp(page);
  const idPart = target.handle.slice(2, 9).toUpperCase();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/explore");
  const searchBox = guest
    .getByRole("search", { name: "ユーザー検索" })
    .getByRole("searchbox", { name: "ユーザーを検索" });
  await searchBox.fill(idPart);
  await searchBox.press("Enter");
  await expect(guest).toHaveURL(`/search?q=${idPart}`);

  const results = guest.getByRole("list", { name: "検索結果" });
  await expect(results).toContainText(target.displayName);
  await results.getByRole("link", { name: new RegExp(target.handle) }).click();
  await expect(guest).toHaveURL(`/users/${target.handle}`);

  // 検索画面：入力が止まると自動で検索し、URL も変わる（表示名の一部で）
  await guest.goto("/search");
  const input = guest.getByRole("searchbox", { name: "ユーザーを検索" });
  const namePart = target.displayName.slice(-6);
  await input.fill(namePart);
  await expect(results).toContainText(`@${target.handle}`);
  await expect(guest).toHaveURL(`/search?q=${namePart}`);

  // 見つからないとき
  await input.fill("zz_no_such_user_zz");
  await expect(guest.getByRole("status")).toContainText(
    "に一致するユーザーは見つかりませんでした",
  );
});
