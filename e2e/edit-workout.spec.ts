import { expect, test } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch, openWorkout } from "./helpers/workout";

test("履歴からワークアウトを開いて直し、削除できる", async ({ page }) => {
  test.slow();
  await signUp(page);

  // ベンチプレス 60kg×10 を記録して終える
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
  await page.getByRole("link", { name: "記録トップへ" }).click();

  // 履歴から開く
  const history = page.getByRole("list", { name: "履歴" });
  await expect(history).toContainText("1 セット・600 kg");
  await history.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "ワークアウトの編集" }),
  ).toBeVisible();

  // 重量とメモを直して保存すると、履歴に反映される
  const edit = page.getByRole("region", { name: "ベンチプレス" });
  await edit.getByRole("textbox", { name: "1セット目の重量（kg）" }).fill("70");
  await page.getByLabel("メモ").fill("重量を直した");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL("/workouts");
  await expect(history).toContainText("1 セット・700 kg");

  // 開き直すと直した値が出ている
  await history.getByRole("link").first().click();
  await expect(
    page
      .getByRole("region", { name: "ベンチプレス" })
      .getByRole("textbox", { name: "1セット目の重量（kg）" }),
  ).toHaveValue("70");
  await expect(page.getByLabel("メモ")).toHaveValue("重量を直した");

  // 削除すると履歴から消える
  await page.getByRole("button", { name: "このワークアウトを削除" }).click();
  await page
    .getByRole("group", { name: "削除の確認" })
    .getByRole("button", { name: "削除する" })
    .click();
  await expect(page).toHaveURL("/workouts");
  await expect(page.getByText(/まだ記録がありません/)).toBeVisible();
});

test("存在しないワークアウトの編集画面は 404", async ({ page }) => {
  await signUp(page);
  await page.goto("/workouts/01a21000-8800-7000-8000-000000000000");
  // 画面の一部を先に送るため、HTTP のステータスではなく表示で確かめる
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
});
