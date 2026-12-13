import type { MetadataRoute } from "next";

/** アプリの色（アイコンの背景・ブラウザの上部の色）。Tailwind の neutral-900 */
export const THEME_COLOR = "#171717";

/**
 * Web App Manifest（docs/03「PWA」）。ホーム画面に追加すると、ブラウザの枠なし（standalone）で起動する。
 * /manifest.webmanifest として配られ、Next.js が各画面の <head> にリンクを付ける。
 * アイコンは scripts/generate-icons.mjs で scripts/icon.svg から書き出す。
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Workout Log",
    short_name: "Workout Log",
    description: "筋トレの記録と共有",
    lang: "ja",
    // ログインしていなければ proxy が全体タイムライン（/explore）へ移す
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: THEME_COLOR,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
