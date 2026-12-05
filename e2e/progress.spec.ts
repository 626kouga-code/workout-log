import { expect, test } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch, openWorkout } from "./helpers/workout";

/** 日本時間の今週の月曜日を "M/d" で（週間サマリーの週のラベル） */
function jstThisMonday(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(
    get("weekday"),
  );
  const monday = new Date(
    Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day"))),
  );
  monday.setUTCDate(monday.getUTCDate() - weekday);
  return `${monday.getUTCMonth() + 1}/${monday.getUTCDate()}`;
}

test("進捗トップ：終えたワークアウトが週間サマリー・部位別の割合・自己ベスト一覧に出る", async ({
  page,
}) => {
  test.slow();
  await signUp(page);

  await page.goto("/progress");
  await expect(
    page.getByText("まだ自己ベストはありません。", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "体重を記録する" }),
  ).toHaveAttribute("href", "/progress/body");

  // ベンチプレス 60kg×10 と 62.5kg×8 を記録して終える
  await openWorkout(page);
  const dialog = await openPickerAndSearch(page, "ベンチプレス");
  await dialog.getByRole("button", { name: /^ベンチプレス/ }).click();
  const bench = page.getByRole("region", { name: "ベンチプレス" });
  await bench
    .getByRole("textbox", { name: "1セット目の重量（kg）" })
    .fill("60");
  await bench.getByRole("textbox", { name: "1セット目の回数" }).fill("10");
  await bench.getByRole("button", { name: "1セット目を完了" }).click();
  await bench.getByRole("button", { name: "セットを追加" }).click();
  await bench
    .getByRole("textbox", { name: "2セット目の重量（kg）" })
    .fill("62.5");
  await bench.getByRole("textbox", { name: "2セット目の回数" }).fill("8");
  await bench.getByRole("button", { name: "2セット目を完了" }).click();
  await page.getByRole("button", { name: "ワークアウトを終了" }).click();
  await page
    .getByRole("group", { name: "終了の確認" })
    .getByRole("button", { name: "終了する" })
    .click();
  await expect(page).toHaveURL(/\/workouts\/summary\?id=/);

  // 終えてすぐタブで進捗へ。送信が描画に間に合わなくても、送り終えたら取り直して出る
  await page
    .getByRole("navigation", { name: "メイン" })
    .getByRole("link", { name: "進捗" })
    .click();
  await expect(page).toHaveURL("/progress");
  const records = page.getByRole("list", { name: "自己ベスト" });
  // 並列実行で負荷が高いと、終了の送信だけで数秒かかることがあるので長めに待つ
  await expect(records).toBeVisible({ timeout: 15_000 });

  // 週間サマリー：今週が 1 日・1,100kg
  const thisWeek = jstThisMonday();
  await expect(
    page
      .getByRole("table", { name: "週ごとのトレーニング日数" })
      .getByRole("row", { name: `${thisWeek} 1日` }),
  ).toBeAttached();
  await expect(
    page
      .getByRole("table", { name: "週ごとの総ボリューム" })
      .getByRole("row", { name: `${thisWeek} 1,100kg` }),
  ).toBeAttached();

  // 部位別の割合：胸が 100%
  await expect(page.getByRole("list", { name: "部位別の割合" })).toContainText(
    "胸100%（2セット）",
  );

  // 自己ベスト：最大重量 62.5kg、推定 1RM 80kg（60kg×10）
  const item = records.getByRole("listitem");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("ベンチプレス");
  await expect(item).toContainText("最大重量 62.5kg");
  await expect(item).toContainText("推定 1RM 80kg");

  // 開くと、重量ごとの最大回数が見える
  const byWeight = item.getByRole("table", {
    name: "ベンチプレスの重量ごとの最大回数",
  });
  await expect(byWeight).toBeHidden();
  await item.getByText("ベンチプレス", { exact: true }).click();
  await expect(byWeight).toBeVisible();
  await expect(
    byWeight.getByRole("row", { name: /^62\.5kg 8回/ }),
  ).toBeVisible();
  await expect(byWeight.getByRole("row", { name: /^60kg 10回/ })).toBeVisible();
});
