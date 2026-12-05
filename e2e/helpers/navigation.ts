import type { Page } from "@playwright/test";

/**
 * page.goto の代わり。アプリが画面のデータを取り直している最中（記録の送信後の router.refresh など）に
 * 開き直すと、WebKit（mobile のテスト）では打ち切られた取得を Next.js が失敗とみなし、
 * 「同じ URL へ普通のページ移動」をし直す（コンソールに "Failed to fetch RSC payload … Falling back to
 * browser navigation"）。すると Playwright の goto は
 * 「Navigation to X is interrupted by another navigation to X」で失敗する（#61）。
 *
 * 行き先は同じ画面なので、割り込んだ移動が同じ URL のときだけ、その移動が終わるのを待って続ける。
 * 別の URL への割り込み・ほかのエラーは、これまでどおり失敗にする。
 */
export async function gotoPage(page: Page, url: string): Promise<void> {
  try {
    await page.goto(url);
  } catch (error) {
    const match =
      error instanceof Error &&
      /Navigation to "([^"]+)" is interrupted by another navigation to "([^"]+)"/.exec(
        error.message,
      );
    if (!match || match[1] !== match[2]) throw error;
    await page.waitForURL(url);
    await page.waitForLoadState("load");
  }
}
