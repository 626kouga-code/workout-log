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

/** 日本時間の今日を "YYYY/M/D" で（グラフの表の日付） */
function jstTodayDisplay(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}/${get("month")}/${get("day")}`;
}

test("種目別グラフ：自己ベスト一覧から開き、期間と種目を切り替えられる", async ({
  page,
}) => {
  test.slow();
  await signUp(page);

  // ベンチプレス 60kg×10 とスクワット 100kg×5 を記録して終える
  await openWorkout(page);
  for (const [name, weight, reps] of [
    ["ベンチプレス", "60", "10"],
    ["スクワット", "100", "5"],
  ]) {
    const dialog = await openPickerAndSearch(page, name);
    await dialog.getByRole("button", { name: new RegExp(`^${name}`) }).click();
    const card = page.getByRole("region", { name });
    await card
      .getByRole("textbox", { name: "1セット目の重量（kg）" })
      .fill(weight);
    await card.getByRole("textbox", { name: "1セット目の回数" }).fill(reps);
    await card.getByRole("button", { name: "1セット目を完了" }).click();
  }
  await page.getByRole("button", { name: "ワークアウトを終了" }).click();
  await page
    .getByRole("group", { name: "終了の確認" })
    .getByRole("button", { name: "終了する" })
    .click();
  await expect(page).toHaveURL(/\/workouts\/summary\?id=/);

  // 進捗トップの自己ベスト一覧で、ベンチプレスを開いて「グラフを見る」
  await page
    .getByRole("navigation", { name: "メイン" })
    .getByRole("link", { name: "進捗" })
    .click();
  const records = page.getByRole("list", { name: "自己ベスト" });
  // 並列実行で負荷が高いと、終了の送信だけで数秒かかることがあるので長めに待つ
  await expect(records).toBeVisible({ timeout: 15_000 });
  await records.getByText("ベンチプレス", { exact: true }).click();
  await records
    .getByRole("link", { name: "ベンチプレスのグラフを見る" })
    .click();

  // 既定の期間は 3 か月。今日の点が表にある
  await expect(page).toHaveURL(/\/progress\/exercises\/[0-9a-f-]+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "ベンチプレス" }),
  ).toBeVisible();
  const ranges = page.getByRole("navigation", { name: "期間" });
  await expect(ranges.getByRole("link", { name: "3か月" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const today = jstTodayDisplay();
  await expect(
    page
      .getByRole("table", { name: "日ごとの最大重量・推定 1RM" })
      .getByRole("row", { name: `${today} 60kg 80kg` }),
  ).toBeAttached();
  await expect(
    page
      .getByRole("table", { name: "日ごとの総ボリューム" })
      .getByRole("row", { name: `${today} 600kg` }),
  ).toBeAttached();
  // その種目の自己ベストが開いた状態で出る
  await expect(
    page.getByRole("table", { name: "ベンチプレスの重量ごとの最大回数" }),
  ).toBeVisible();

  // 期間を 1 年に切り替える
  await ranges.getByRole("link", { name: "1年" }).click();
  await expect(page).toHaveURL(/\?range=1y$/);
  await expect(ranges.getByRole("link", { name: "1年" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // 種目をスクワットに切り替える（期間はそのまま）
  await page
    // cacheComponents で前の画面が隠れて残るので、getByLabel ではなく getByRole で選ぶ
    .getByRole("combobox", { name: "種目" })
    .selectOption({ label: "スクワット" });
  await expect(
    page.getByRole("heading", { level: 1, name: "スクワット" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\?range=1y$/);
  await expect(
    page
      .getByRole("table", { name: "日ごとの総ボリューム" })
      .getByRole("row", { name: `${today} 500kg` }),
  ).toBeAttached();
});

test("存在しない種目のグラフは 404", async ({ page }) => {
  await signUp(page);
  await page.goto("/progress/exercises/01a21000-ffff-7000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "404" })).toBeVisible();
});
