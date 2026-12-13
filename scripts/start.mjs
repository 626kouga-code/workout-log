/**
 * 本番のコンテナの起動（Dockerfile の CMD）。
 * 1. DB の接続文字列を用意する（scripts/database-url.mjs）
 * 2. マイグレーションを流す（prisma migrate deploy。適用済みなら何もしない）
 * 3. 初期データ（プリセット種目）を入れる（upsert なので、何度流しても同じ結果になる）
 * 4. Next.js のサーバーを起動する
 * どれかが失敗したら終了コード 1 で止まる。ECS がタスクを起動し直す。
 */
import { spawn } from "node:child_process";
import { delimiter, resolve } from "node:path";
import { buildDatabaseUrl } from "./database-url.mjs";

const env = {
  ...process.env,
  DATABASE_URL: buildDatabaseUrl(process.env),
  // npm を通さずに動かすので、初期データの投入（prisma.config.ts の seed）が使う tsx が見えるようにする
  PATH: [resolve("node_modules/.bin"), process.env.PATH].join(delimiter),
};
const port = env.PORT || "3000";

/** node でコマンドを動かし、終了コードを返す。止める合図（SIGTERM など）は子に伝える */
function run(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { env, stdio: "inherit" });
    const forward = (signal) => child.kill(signal);
    process.on("SIGTERM", forward);
    process.on("SIGINT", forward);
    child.on("exit", (code, signal) => {
      process.off("SIGTERM", forward);
      process.off("SIGINT", forward);
      resolve(code ?? (signal ? 1 : 0));
    });
  });
}

const PRISMA = "node_modules/prisma/build/index.js";
const steps = [
  ["マイグレーション", [PRISMA, "migrate", "deploy"]],
  ["初期データの投入", [PRISMA, "db", "seed"]],
];
for (const [name, args] of steps) {
  console.log(`[start] ${name}`);
  const code = await run(args);
  if (code !== 0) {
    console.error(`[start] ${name}に失敗しました（終了コード ${code}）`);
    process.exit(1);
  }
}

console.log(`[start] Next.js を起動（ポート ${port}）`);
process.exit(
  await run(["node_modules/next/dist/bin/next", "start", "-p", port]),
);
