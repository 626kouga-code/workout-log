import { expect, test } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch, openWorkout } from "./helpers/workout";
import { gotoPage } from "./helpers/navigation";

/** 日本時間の今日の「日」（カレンダーの数字） */
function jstDayOfMonth(): number {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tokyo",
      day: "numeric",
    }).format(new Date()),
  );
}

test("終えたワークアウトが、記録トップの履歴とカレンダーに出る", async ({
  page,
}) => {
  test.slow();
  await signUp(page);

  await gotoPage(page, "/workouts");
  await expect(page.getByText(/まだ記録がありません/)).toBeVisible();

  // ワークアウトを記録して終える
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

  // 記録トップに戻ると、履歴に出る（送り終える前なら、送ったあとに取り直す）
  await page.getByRole("link", { name: "記録トップへ" }).click();
  const history = page.getByRole("list", { name: "履歴" });
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history).toContainText("ベンチプレス");
  await expect(history).toContainText("1 セット・600 kg");

  // 日本時間の今日に印が付く
  const calendar = page.getByRole("region", { name: "カレンダー" });
  await expect(
    calendar.getByRole("cell", {
      name: `${jstDayOfMonth()} 記録あり 今日`,
      exact: true,
    }),
  ).toBeVisible();

  // 部位で絞り込める
  await page.getByLabel("部位で絞り込む").selectOption("LEGS");
  await expect(page.getByText("条件に合う記録がありません。")).toBeVisible();
  await page.getByLabel("部位で絞り込む").selectOption("CHEST");
  await expect(history.getByRole("listitem")).toHaveCount(1);

  // 前の月には印がない
  await calendar.getByRole("link", { name: "前の月" }).click();
  await expect(page).toHaveURL(/\/workouts\?month=\d{4}-\d{2}$/);
  await expect(calendar.getByRole("cell", { name: /記録あり/ })).toHaveCount(0);
});
