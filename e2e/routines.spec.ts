import { expect, test } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch } from "./helpers/workout";

test("メニューを作り、編集して並べ替え、削除できる", async ({ page }) => {
  test.slow();
  await signUp(page);

  // 記録トップからメニュー一覧へ
  await page.goto("/workouts");
  await page.getByRole("link", { name: "メニュー", exact: true }).click();
  await expect(page).toHaveURL("/routines");
  await expect(page.getByText("メニューはまだありません。")).toBeVisible();

  // 作る：ベンチプレス 60kg×10 と腕立て伏せ
  await page.getByRole("link", { name: "新しいメニューを作る" }).click();
  await expect(page).toHaveURL("/routines/new");
  await page.getByRole("textbox", { name: "メニュー名" }).fill("胸の日");
  let dialog = await openPickerAndSearch(page, "ベンチプレス");
  await dialog.getByRole("button", { name: /^ベンチプレス/ }).click();
  dialog = await openPickerAndSearch(page, "腕立て伏せ");
  await dialog.getByRole("button", { name: /^腕立て伏せ/ }).click();
  await page
    .getByRole("textbox", { name: "ベンチプレスの重量（kg）" })
    .fill("60");
  await page.getByRole("button", { name: "保存" }).click();

  // 一覧に出る
  await expect(page).toHaveURL("/routines");
  const list = page.getByRole("list", { name: "メニューの一覧" });
  await expect(list).toContainText("胸の日");
  await expect(list).toContainText("2 種目");

  // もう一度「新しいメニュー」を開くと、前の入力は残っていない
  await page.getByRole("link", { name: "新しいメニューを作る" }).click();
  await expect(page.getByRole("textbox", { name: "メニュー名" })).toHaveValue(
    "",
  );
  await expect(page.getByText(/種目がありません/)).toBeVisible();
  await page.getByRole("link", { name: "← メニュー一覧へ" }).click();
  await expect(page).toHaveURL("/routines");

  // 開くと保存した値が出ている。並べ替えて名前を変える
  await list.getByRole("link", { name: /胸の日/ }).click();
  await expect(page).toHaveURL(/\/routines\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("textbox", { name: "ベンチプレスの重量（kg）" }),
  ).toHaveValue("60");
  await page.getByRole("button", { name: "腕立て伏せを上へ" }).click();
  await page
    .getByRole("textbox", { name: "メニュー名" })
    .fill("胸の日（自重から）");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL("/routines");

  await list.getByRole("link", { name: /胸の日（自重から）/ }).click();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveText([
    /^1\. 腕立て伏せ/,
    /^2\. ベンチプレス/,
  ]);

  // 削除すると一覧から消える
  await page.getByRole("button", { name: "このメニューを削除" }).click();
  await page
    .getByRole("group", { name: "削除の確認" })
    .getByRole("button", { name: "削除する" })
    .click();
  await expect(page).toHaveURL("/routines");
  await expect(page.getByText("メニューはまだありません。")).toBeVisible();
});

test("存在しないメニューの編集画面は 404", async ({ page }) => {
  await signUp(page);
  await page.goto("/routines/01a21000-8800-7000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
});

test("ログインしていなければ、メニュー一覧はログイン画面へ移る", async ({
  page,
}) => {
  await page.goto("/routines");
  await expect(page).toHaveURL("/login?next=%2Froutines");
});
