import { expect, test, type Page } from "@playwright/test";
import { signUp } from "./helpers/auth";
import { openPickerAndSearch, openWorkout } from "./helpers/workout";

/** 記録画面で種目を追加する */
async function addBench(page: Page) {
  const dialog = await openPickerAndSearch(page, "ベンチプレス");
  await dialog.getByRole("button", { name: /^ベンチプレス/ }).click();
  await expect(dialog).toBeHidden();
  return page.getByRole("region", { name: "ベンチプレス" });
}

test("圏外での記録：入力すると未送信が増え、通信が戻ると自動で送り、再読み込みしても残る", async ({
  page,
  context,
}) => {
  test.slow();
  await signUp(page);
  await openWorkout(page);
  const bench = await addBench(page);
  const status = page.getByRole("status").filter({ hasText: "未送信" });

  // 圏外にしてセットを入力・完了する
  await context.setOffline(true);
  await bench
    .getByRole("textbox", { name: "1セット目の重量（kg）" })
    .fill("70");
  await bench.getByRole("textbox", { name: "1セット目の回数" }).fill("5");
  await bench.getByRole("textbox", { name: "1セット目の回数" }).press("Enter");
  await bench.getByRole("button", { name: "1セット目を完了" }).click();
  await expect(status).toContainText(/未送信 [1-9]\d* 件/);
  await expect(status).toContainText("圏外です");

  // 通信が戻ると自動で送り、未送信の表示が消える
  await context.setOffline(false);
  await expect(status).toBeHidden();

  // 再読み込みしても残っている
  await page.reload();
  const reloaded = page.getByRole("region", { name: "ベンチプレス" });
  await expect(
    reloaded.getByRole("textbox", { name: "1セット目の重量（kg）" }),
  ).toHaveValue("70");
  await expect(
    reloaded.getByRole("button", { name: "1セット目を完了" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test.describe("Service Worker を使う", () => {
  test.use({ serviceWorkers: "allow" });

  test("圏外でも記録画面を開き直せ、ほかの画面には「記録中」のバーが出る", async ({
    page,
    context,
  }) => {
    test.slow();
    await signUp(page);
    await openWorkout(page);
    await addBench(page);
    // Service Worker が動き出し、記録画面を保存するまで待つ
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect(
      page.getByRole("region", { name: "ベンチプレス" }),
    ).toBeVisible();

    // 圏外のまま開き直しても、記録画面が表示される
    await context.setOffline(true);
    await page.reload();
    await expect(
      page.getByRole("heading", { level: 1, name: "記録中" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "ベンチプレス" }),
    ).toBeVisible();

    // 記録画面以外は、圏外だと「オフラインです」の画面になる
    await page.goto("/progress");
    await expect(
      page.getByRole("heading", { level: 1, name: "オフラインです" }),
    ).toBeVisible();
    // そこから記録画面へは、圏外のまま戻れる
    await page.getByRole("link", { name: "記録画面を開く" }).click();
    await expect(
      page.getByRole("region", { name: "ベンチプレス" }),
    ).toBeVisible();

    // 通信を戻してほかの画面へ行くと、「記録中」のバーから記録画面に戻れる
    await context.setOffline(false);
    await page.goto("/exercises");
    await page.getByRole("link", { name: /記録中/ }).click();
    await expect(page).toHaveURL("/workouts/current");
  });

  test("新しい版の Service Worker が有効になると、保存した記録画面を取り直し、圏外でも動く", async ({
    page,
    context,
    browserName,
  }) => {
    // 版の切り替えを「登録の解除 → 入れ直し」でまねる。Playwright の WebKit では、入れ直したあとの
    // 事前キャッシュが空になり、本物の更新（新しい sw.js が配られる）と違う動きになるので Chromium だけで確かめる。
    // 取り直しの中身は src/lib/offline-page-cache.test.ts でも確かめている
    test.skip(
      browserName === "webkit",
      "WebKit では Service Worker の入れ直しを正しくまねられない",
    );
    test.slow();
    await signUp(page);
    await openWorkout(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // 読み込み直して、記録画面を保存させる
    await page.reload();
    await expect(
      page.getByRole("heading", { level: 1, name: "記録中" }),
    ).toBeVisible();

    // 記録画面を離れる（開いたままだと、開き直したときの保存で上書きされ、確かめたいことが分からなくなる）
    await page.goto("/exercises");
    const readCachedRecordPage = (target: Page) =>
      target.evaluate(async () => {
        const cache = await caches.open("workout-pages");
        const cached = await cache.match(`${location.origin}/workouts/current`);
        return cached ? await cached.text() : null;
      });

    // 保存した記録画面を、古い版の HTML の代わり（目印入り）に差し替える
    await page.evaluate(async () => {
      const cache = await caches.open("workout-pages");
      await cache.put(
        `${location.origin}/workouts/current`,
        new Response("<!DOCTYPE html><p>STALE-PAGE</p>", {
          headers: { "Content-Type": "text/html" },
        }),
      );
    });
    expect(await readCachedRecordPage(page)).toContain("STALE-PAGE");

    // 新しい版に切り替わったときのまねごと：登録を解除してページを閉じ（解除が完了する）、
    // 開き直すと Service Worker が入り直して有効になる
    await page.evaluate(async () => {
      for (const registration of await navigator.serviceWorker.getRegistrations()) {
        await registration.unregister();
      }
    });
    await page.close();
    const next = await context.newPage();
    await next.goto("/exercises");

    // 有効になったときに、記録画面を今の版で取り直している（記録画面は開いていない）
    await expect
      .poll(() => readCachedRecordPage(next), { timeout: 30_000 })
      .toContain("<html");
    expect(await readCachedRecordPage(next)).not.toContain("STALE-PAGE");

    // 圏外で開いても、取り直した記録画面が動く（JS は新しい Service Worker の事前キャッシュから）
    await context.setOffline(true);
    await next.goto("/workouts/current");
    await next.getByRole("button", { name: "種目を追加" }).click();
    await expect(next.getByRole("dialog")).toBeVisible();
  });
});
