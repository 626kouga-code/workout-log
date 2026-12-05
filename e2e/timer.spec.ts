import { expect, test, type Locator } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch, openWorkout } from "./helpers/workout";
import { gotoPage } from "./helpers/navigation";

test("セットを完了にすると休憩タイマーが始まり、時間が来ると「休憩終了」になる", async ({
  page,
}) => {
  test.slow();
  // 時計を操作できるようにする（休憩の 90 秒を待たずに進める）
  await page.clock.install();
  await signUp(page);
  await openWorkout(page);
  const dialog = await openPickerAndSearch(page, "ベンチプレス");
  await dialog.getByRole("button", { name: /^ベンチプレス/ }).click();
  const bench = page.getByRole("region", { name: "ベンチプレス" });
  await bench
    .getByRole("textbox", { name: "1セット目の重量（kg）" })
    .fill("60");
  await bench.getByRole("textbox", { name: "1セット目の回数" }).fill("10");
  await bench.getByRole("button", { name: "1セット目を完了" }).click();

  const timer = page.getByRole("timer", { name: "休憩タイマー" });
  await expect(timer).toContainText("休憩（ベンチプレス）");
  const before = await remaining(timer);
  expect(before).toBeGreaterThan(60);
  expect(before).toBeLessThanOrEqual(90);
  await page.getByRole("button", { name: "15秒増やす" }).click();
  // 時計は実際の時間でも進むので、増えた量は少し余裕を持って確かめる
  await expect.poll(() => remaining(timer)).toBeGreaterThanOrEqual(before + 10);

  await page.clock.fastForward("01:46");
  await expect(
    page.getByRole("status").filter({ hasText: "休憩終了" }),
  ).toContainText("休憩終了（ベンチプレス）");
  await page.getByRole("button", { name: "閉じる" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "休憩終了" }),
  ).toHaveCount(0);
});

test("タイマー画面でプリセットの秒数を選んで使える", async ({ page }) => {
  test.slow();
  await page.clock.install();
  await signUp(page);
  await gotoPage(page, "/workouts");
  await page.getByRole("link", { name: "タイマー", exact: true }).click();
  await expect(page).toHaveURL("/timer");

  await page.getByRole("button", { name: "30秒で開始" }).click();
  const timer = page.getByRole("timer", { name: "休憩タイマー" });
  const before = await remaining(timer);
  expect(before).toBeLessThanOrEqual(30);
  await page.clock.fastForward("00:10");
  await expect.poll(() => remaining(timer)).toBeLessThanOrEqual(before - 10);

  // 画面を離れて戻っても、続きから表示する
  await gotoPage(page, "/workouts");
  await page.clock.fastForward("00:25");
  await page.goto("/timer");
  await expect(
    page.getByRole("status").filter({ hasText: "休憩終了" }),
  ).toContainText("休憩終了");
});

test("ログインしていなければ、タイマー画面はログイン画面へ移る", async ({
  page,
}) => {
  await page.goto("/timer");
  await expect(page).toHaveURL("/login?next=%2Ftimer");
});

/** タイマーに出ている残り時間（"1:30" など）を秒数にする */
async function remaining(timer: Locator): Promise<number> {
  const match = (await timer.textContent())?.match(/(\d+):(\d{2})/);
  if (!match) throw new Error("残り時間が見つかりません");
  return Number(match[1]) * 60 + Number(match[2]);
}
