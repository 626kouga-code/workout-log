import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers/auth";

/** 日本時間の今日から days 日ずらした日付を "YYYY-MM-DD" と "YYYY/M/D"（画面の表示）で */
function jstDate(days = 0): { iso: string; display: string } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date());
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)!.value);
  const date = new Date(
    Date.UTC(get("year"), get("month") - 1, get("day") + days),
  );
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  return {
    iso: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    display: `${y}/${m}/${d}`,
  };
}

const recordForm = (page: Page) =>
  page.getByRole("form", { name: "体重の記録" });

async function recordWeight(
  page: Page,
  { date, weight, fat = "" }: { date?: string; weight: string; fat?: string },
) {
  const form = recordForm(page);
  if (date) await form.getByLabel("日付").fill(date);
  await form.getByRole("textbox", { name: "体重（kg）" }).fill(weight);
  await form.getByRole("textbox", { name: "体脂肪率（%・任意）" }).fill(fat);
  await form.getByRole("button", { name: "記録する" }).click();
  await expect(form.getByRole("status")).toContainText("の体重を記録しました");
}

test("進捗と体重：体重を記録・上書き・修正・削除でき、目標線と目標との差が出る", async ({
  page,
}) => {
  test.slow();
  await signUp(page);
  const today = jstDate();
  const yesterday = jstDate(-1);

  // 進捗トップから体重の画面へ
  await page.goto("/progress");
  await expect(page.getByText("まだ体重の記録がありません。")).toBeVisible();
  await page.getByRole("link", { name: "体重を記録する" }).click();
  await expect(page).toHaveURL("/progress/body");
  await expect(recordForm(page).getByLabel("日付")).toHaveValue(today.iso);

  // 今日の体重を記録すると、最新の体重とグラフ（読み上げ用の表）に出る
  await recordWeight(page, { weight: "60.5", fat: "15.2" });
  const latest = page.getByRole("region", { name: "最新の体重" });
  await expect(latest).toContainText("60.5kg");
  const weights = page.getByRole("table", { name: "日ごとの体重" });
  await expect(
    weights.getByRole("row", { name: `${today.display} 60.5kg 60.5kg` }),
  ).toBeAttached();
  await expect(
    page
      .getByRole("table", { name: "日ごとの体脂肪率" })
      .getByRole("row", { name: `${today.display} 15.2%` }),
  ).toBeAttached();

  // 同じ日に入れ直すと上書き（1 日 1 件）
  await recordWeight(page, { weight: "60.1" });
  const list = page.getByRole("list", { name: "体重の記録の一覧" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list).toContainText("60.1kg");

  // 昨日の分を足すと、今日の 7 日間の移動平均は 2 日の平均
  await recordWeight(page, { date: yesterday.iso, weight: "61.1" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(
    weights.getByRole("row", { name: `${today.display} 60.1kg 60.6kg` }),
  ).toBeAttached();

  // 目標体重を設定すると、目標との差が出る
  const target = page.getByRole("form", { name: "目標体重" });
  await target.getByRole("textbox", { name: "目標体重（kg）" }).fill("58");
  await target.getByRole("button", { name: "目標を保存" }).click();
  await expect(target.getByRole("status")).toHaveText("目標体重を保存しました");
  await expect(latest).toContainText("目標まであと 2.1kg");

  // 一覧の「修正」で今日の値をフォームに入れ、直して記録する
  await list
    .getByRole("button", { name: `${today.display}の記録を修正` })
    .click();
  const weightInput = recordForm(page).getByRole("textbox", {
    name: "体重（kg）",
  });
  await expect(weightInput).toHaveValue("60.1");
  await weightInput.fill("59.9");
  await recordForm(page).getByRole("button", { name: "記録する" }).click();
  await expect(list).toContainText("59.9kg");
  await expect(latest).toContainText("目標まであと 1.9kg");

  // 昨日の記録を削除する（確認つき）
  await list
    .getByRole("button", { name: `${yesterday.display}の記録を削除` })
    .click();
  await list
    .getByRole("group", { name: `${yesterday.display}の記録の削除の確認` })
    .getByRole("button", { name: "削除する" })
    .click();
  await expect(list.getByRole("listitem")).toHaveCount(1);

  // 進捗トップに最新の体重と目標との差が出る
  await page.getByRole("link", { name: "← 進捗" }).click();
  await expect(page).toHaveURL("/progress");
  const status = page.getByRole("region", { name: "体重", exact: true });
  await expect(status).toContainText("59.9kg");
  await expect(status).toContainText("目標まであと 1.9kg");
});

test("体重の入力が範囲外ならエラーを出し、記録しない", async ({ page }) => {
  await signUp(page);
  await page.goto("/progress/body");
  const form = recordForm(page);
  await form.getByRole("textbox", { name: "体重（kg）" }).fill("19.9");
  await form.getByRole("button", { name: "記録する" }).click();
  await expect(form.getByRole("alert")).toHaveText("体重は 20kg 以上です");
  await expect(
    page.getByText("この期間の記録はありません。").first(),
  ).toBeVisible();
});

test("ログインしていなければ、体重の画面はログイン画面へ移る", async ({
  page,
}) => {
  await page.goto("/progress/body");
  await expect(page).toHaveURL("/login?next=%2Fprogress%2Fbody");
});
