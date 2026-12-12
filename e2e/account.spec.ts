import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { logIn, signUp, signUpVerified } from "./helpers/auth";

test("退会：パスワードを入力して退会 → ログインできなくなり、投稿が消え、同じメールアドレスで登録し直せる", async ({
  page,
}) => {
  test.slow();
  const user = await signUpVerified(page);

  // 投稿しておく
  const body = `消える投稿 ${randomBytes(4).toString("hex")}`;
  await page.goto("/posts/new");
  const form = page.getByRole("form", { name: "投稿の作成" });
  await form.getByRole("textbox", { name: "本文" }).fill(body);
  await form.getByRole("button", { name: "投稿する" }).click();
  await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/);
  const postUrl = page.url();

  // プロフィール編集の下から退会画面へ
  await page.goto("/settings/profile");
  await page.getByRole("link", { name: "退会する" }).click();
  await expect(page).toHaveURL("/settings/account");
  await expect(
    page.getByRole("heading", { name: /すべて削除され、元に戻せません/ }),
  ).toBeVisible();

  // パスワードが違えば退会しない
  const deleteForm = page.getByRole("form", { name: "退会" });
  await deleteForm.getByLabel("パスワード").fill("wrong-password");
  await deleteForm.getByRole("button", { name: "退会する" }).click();
  await expect(deleteForm.getByText("パスワードが違います")).toBeVisible();
  await expect(page).toHaveURL("/settings/account");

  // 正しいパスワードで退会 → 未ログインのトップへ
  await deleteForm.getByLabel("パスワード").fill(user.password);
  await deleteForm.getByRole("button", { name: "退会する" }).click();
  await expect(page).toHaveURL("/explore", { timeout: 15_000 });
  await expect(
    page.getByRole("link", { name: "ログイン" }).first(),
  ).toBeVisible();

  // 投稿は消えている
  await page.goto(postUrl);
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();

  // ログインできない
  await page.goto("/login");
  await logIn(page, user);
  await expect(
    page.getByText("メールアドレスまたはパスワードが違います"),
  ).toBeVisible();

  // 同じメールアドレス・ユーザーIDで登録し直せる
  await signUp(page, user);
});
