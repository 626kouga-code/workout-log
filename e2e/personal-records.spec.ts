import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch } from "./helpers/workout";
import { gotoPage } from "./helpers/navigation";

/** ベンチプレス 60kg×10 を 3 セットのメニュー「胸の日」を作る */
async function createChestDay(page: Page) {
  await page.goto("/routines/new");
  const dialog = await openPickerAndSearch(page, "ベンチプレス");
  await dialog.getByRole("button", { name: /^ベンチプレス/ }).click();
  await page.getByRole("textbox", { name: "メニュー名" }).fill("胸の日");
  await page
    .getByRole("textbox", { name: "ベンチプレスの重量（kg）" })
    .fill("60");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL("/routines");
}

/** 記録トップの「メニューから開始」で胸の日を始める */
async function startChestDay(page: Page) {
  await gotoPage(page, "/workouts");
  await page.getByRole("button", { name: "胸の日を開始" }).click();
  await expect(page).toHaveURL("/workouts/current");
}

async function finish(page: Page) {
  await page.getByRole("button", { name: "ワークアウトを終了" }).click();
  await page
    .getByRole("group", { name: "終了の確認" })
    .getByRole("button", { name: "終了する" })
    .click();
  await expect(page).toHaveURL(/\/workouts\/summary\?id=/);
}

const prBadge = (page: Page) =>
  page.getByRole("img", { name: /^自己ベスト更新/ });

test("記録と自己ベスト：メニューから始め、前回より重いセットを完了すると PR バッジが出て、完了画面にまとめて出る", async ({
  page,
}) => {
  test.slow();
  await signUp(page);
  await createChestDay(page);

  // 1 回目：初めての記録なので、自己ベストとして数えない
  await startChestDay(page);
  const bench = page.getByRole("region", { name: "ベンチプレス" });
  await bench.getByRole("button", { name: "1セット目を完了" }).click();
  await expect(page.getByRole("timer", { name: "休憩タイマー" })).toContainText(
    "休憩（ベンチプレス）",
  );
  await expect(prBadge(page)).toHaveCount(0);
  await finish(page);
  await expect(page.getByText("更新した自己ベスト")).toHaveCount(0);

  // 2 回目：62.5kg×10 で最大重量と推定 1RM を更新
  await startChestDay(page);
  await bench
    .getByRole("button", { name: "1セット目の重量を2.5kg増やす" })
    .click();
  await expect(
    bench.getByRole("textbox", { name: "1セット目の重量（kg）" }),
  ).toHaveValue("62.5");
  await bench.getByRole("button", { name: "1セット目を完了" }).click();
  await expect(page.getByRole("timer", { name: "休憩タイマー" })).toContainText(
    "休憩（ベンチプレス）",
  );
  await expect(
    bench.getByRole("img", { name: "自己ベスト更新（最大重量・1RM）" }),
  ).toBeVisible();
  // 前回と同じ 60kg×10 の 2 セット目は更新ではない
  await bench.getByRole("button", { name: "2セット目を完了" }).click();
  await expect(prBadge(page)).toHaveCount(1);

  await finish(page);
  const records = page.getByRole("list", { name: "更新した自己ベスト" });
  await expect(records.getByRole("listitem")).toHaveCount(1);
  await expect(records).toContainText("ベンチプレス");
  await expect(records).toContainText("62.5kg×10");
  await expect(
    records.getByRole("img", { name: "自己ベスト更新（最大重量・1RM）" }),
  ).toBeVisible();
});
