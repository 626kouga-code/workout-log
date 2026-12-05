import { expect, test } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch, openWorkout } from "./helpers/workout";

test("記録にもとづく提案：やっていない部位のお知らせ、おすすめのメニュー、次の目標重量", async ({
  page,
}) => {
  test.slow();
  await signUp(page);

  // まだ記録がなければ、偏りのお知らせは出さない
  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: "自己ベスト" })).toBeVisible();
  await expect(page.getByRole("region", { name: "記録の偏り" })).toHaveCount(0);

  // 脚のメニューを作っておく
  await page.goto("/routines/new");
  const picker = await openPickerAndSearch(page, "スクワット");
  await picker.getByRole("button", { name: /^スクワット/ }).click();
  await page.getByRole("textbox", { name: "メニュー名" }).fill("脚の日");
  await page.getByRole("button", { name: "保存" }).click();
  await expect(page).toHaveURL("/routines");

  // ベンチプレス 60kg×10 を 1 セット完了して終える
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

  // 進捗トップ：胸以外の主要部位をやっていないと知らせる（送り終えたら取り直して出る）
  await page
    .getByRole("navigation", { name: "メイン" })
    .getByRole("link", { name: "進捗" })
    .click();
  const notice = page.getByRole("region", { name: "記録の偏り" });
  // 並列実行で負荷が高いと、終了の送信だけで数秒かかることがあるので長めに待つ
  await expect(notice).toContainText(
    "直近7日間、背中・脚・肩・腕のトレーニングをしていません。",
    { timeout: 15_000 },
  );
  await expect(notice).toContainText("記録にもとづく目安です。");

  // 記録トップ：脚を含むメニューに「おすすめ」
  await notice.getByRole("link", { name: /おすすめのメニュー/ }).click();
  await expect(page).toHaveURL("/workouts");
  await expect(
    page.getByRole("button", { name: "脚の日を開始" }),
  ).toContainText("おすすめ：最近やっていない脚を含む");

  // 次のワークアウト：前回すべて完了したので、次の目安は +2.5kg
  await openWorkout(page);
  const next = await openPickerAndSearch(page, "ベンチプレス");
  await next.getByRole("button", { name: /^ベンチプレス/ }).click();
  await expect(
    page.getByRole("region", { name: "ベンチプレス" }).getByText(/^次の目安：/),
  ).toHaveText("次の目安：62.5kg（前回の目標を達成。+2.5kg）");
});
