import { expect, test } from "@playwright/test";
import { signUp } from "./helpers/auth";

test("設定：プロフィールの歯車から開き、画面スリープ防止を切り替えると保存される", async ({
  page,
}) => {
  const user = await signUp(page);

  // 自分のプロフィールの右上の歯車から開く
  await page.goto("/profile");
  await expect(page).toHaveURL(`/users/${user.handle}`);
  await page.getByRole("link", { name: "設定", exact: true }).click();
  await expect(page).toHaveURL("/settings");
  await expect(
    page.getByRole("heading", { level: 1, name: "設定" }),
  ).toBeVisible();

  // 既定では「画面を消さない」がオン。切ると保存され、読み込み直しても切れたまま
  const toggle = page.getByRole("switch", { name: "記録中に画面を消さない" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  // 保存が終わるとスイッチがまた押せるようになる
  await expect(toggle).toBeEnabled();
  await page.reload();
  await expect(
    page.getByRole("switch", { name: "記録中に画面を消さない" }),
  ).toHaveAttribute("aria-checked", "false");

  // プロフィール編集・退会への導線
  await page.getByRole("link", { name: "プロフィールを編集" }).click();
  await expect(page).toHaveURL("/settings/profile");
  await page.goto("/settings");
  await page.getByRole("link", { name: "退会する" }).click();
  await expect(page).toHaveURL("/settings/account");
  await page.getByRole("link", { name: "← 設定" }).click();
  await expect(page).toHaveURL("/settings");
});

test("他人のプロフィールには歯車が出ない", async ({ page, browser }) => {
  // 2 人分の登録をするので時間がかかる
  test.slow();
  const other = await signUp(page);
  const context = await browser.newContext();
  const viewer = await context.newPage();
  await signUp(viewer);
  await viewer.goto(`/users/${other.handle}`);
  await expect(
    viewer.getByRole("heading", { level: 1, name: other.displayName }),
  ).toBeVisible();
  await expect(
    viewer.getByRole("link", { name: "設定", exact: true }),
  ).toHaveCount(0);
  await context.close();
});

test("Web App Manifest：ホーム画面に追加すると全画面で起動する設定になっている", async ({
  page,
  request,
}) => {
  await page.goto("/explore");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();

  const response = await request.get(href!);
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    name: "Workout Log",
    start_url: "/",
    display: "standalone",
  });
  for (const icon of manifest.icons as { src: string }[]) {
    const image = await request.get(icon.src);
    expect(image.ok()).toBe(true);
    expect(image.headers()["content-type"]).toBe("image/png");
  }
});
