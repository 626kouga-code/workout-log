import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch } from "./helpers/workout";
import { gotoPage } from "./helpers/navigation";

test("メニューを作り、編集して並べ替え、削除できる", async ({ page }) => {
  test.slow();
  await signUp(page);

  // 記録トップからメニュー一覧へ
  await gotoPage(page, "/workouts");
  await page.getByRole("link", { name: "メニュー", exact: true }).click();
  await expect(page).toHaveURL("/routines");
  await expect(
    page.getByRole("main").getByText("メニューはまだありません。"),
  ).toBeVisible();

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
  await expect(
    page.getByRole("main").getByText("メニューはまだありません。"),
  ).toBeVisible();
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

/** ベンチプレス 60kg×10 を 3 セットのメニュー「胸の日」を作り、メニュー一覧に戻る */
async function createChestDay(page: Page) {
  await page.goto("/routines/new");
  // 種目の追加は画面が動き出して（ハイドレーション後）からでないと効かないので先に行い、
  // その前に入れた名前が消えないようにする
  const dialog = await openPickerAndSearch(page, "ベンチプレス");
  await dialog.getByRole("button", { name: /^ベンチプレス/ }).click();
  await page.getByRole("textbox", { name: "メニュー名" }).fill("胸の日");
  await page
    .getByRole("textbox", { name: "ベンチプレスの重量（kg）" })
    .fill("60");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL("/routines");
}

/** 記録画面に、メニューの目標値（60kg×10 が 3 セット・未完了）が入っているか */
async function expectChestDayRecording(page: Page) {
  await expect(page).toHaveURL("/workouts/current");
  const bench = page.getByRole("region", { name: "ベンチプレス" });
  for (const n of [1, 2, 3]) {
    await expect(
      bench.getByRole("textbox", { name: `${n}セット目の重量（kg）` }),
    ).toHaveValue("60");
    await expect(
      bench.getByRole("textbox", { name: `${n}セット目の回数` }),
    ).toHaveValue("10");
  }
  await expect(
    bench.getByRole("textbox", { name: "4セット目の重量（kg）" }),
  ).toHaveCount(0);
}

test("メニュー一覧の「開始」で、目標値が入った記録画面が開く", async ({
  page,
}) => {
  test.slow();
  await signUp(page);
  await createChestDay(page);

  await page.getByRole("button", { name: "胸の日を開始" }).click();
  await expectChestDayRecording(page);

  // 記録中は、別のメニューからは始められない
  await page.goto("/routines");
  await expect(
    page.getByText("記録中のワークアウトがあります。終えてから始めてください"),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "胸の日を開始" }),
  ).toBeDisabled();
});

test("記録トップの「メニューから開始」で、目標値が入った記録画面が開く", async ({
  page,
}) => {
  test.slow();
  await signUp(page);
  await gotoPage(page, "/workouts");
  await expect(
    page.getByRole("link", { name: "メニューを作る" }),
  ).toBeVisible();

  await createChestDay(page);
  await gotoPage(page, "/workouts");
  // 記録トップを開くと、端末にメニューが保存される
  await page.getByRole("button", { name: "胸の日を開始" }).click();
  await expectChestDayRecording(page);
});
