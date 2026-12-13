// アプリアイコン（scripts/icon.svg）から、ホーム画面・タブ用の PNG を書き出す。
// 絵を変えたときに `node scripts/generate-icons.mjs` で作り直して、書き出した画像もコミットする。
import sharp from "sharp";

const SOURCE = "scripts/icon.svg";

const outputs = [
  // manifest（src/app/manifest.ts）で使う。maskable は端末が丸などに切り抜く前提の版（絵は中央に収めてある）
  { file: "public/icon-192.png", size: 192 },
  { file: "public/icon-512.png", size: 512 },
  { file: "public/icon-maskable-512.png", size: 512 },
  // iPhone のホーム画面用（Next.js が <link rel="apple-touch-icon"> を付ける）
  { file: "src/app/apple-icon.png", size: 180 },
  // ブラウザのタブ用（Next.js が <link rel="icon"> を付ける）
  { file: "src/app/icon.png", size: 64 },
];

for (const { file, size } of outputs) {
  await sharp(SOURCE, { density: 300 }).resize(size, size).png().toFile(file);
  console.log(`${file} (${size}px)`);
}
