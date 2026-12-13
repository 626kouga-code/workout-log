/**
 * DB の接続文字列を環境変数から作る（scripts/start.mjs で使う）。
 *
 * - DATABASE_URL があれば、そのまま使う（ローカル・CI）
 * - なければ DB_HOST・DB_PORT・DB_NAME・DB_USER・DB_PASSWORD から組み立てる（AWS）。
 *   RDS が作る DB のパスワードは Secrets Manager に JSON で入り、ECS がキーごとに環境変数で渡すため
 * - DB_SSL_CA（CA 証明書のパス）があれば、Prisma の CLI（マイグレーション）も TLS で接続し、
 *   証明書を確かめるよう、接続文字列に sslcert・sslaccept を付ける。
 *   アプリ本体の接続は src/server/db-config.ts が DB_SSL_CA を読んで TLS にする
 *
 * @param {Record<string, string | undefined>} env
 * @returns {string}
 */
export function buildDatabaseUrl(env) {
  if (env.DATABASE_URL) return env.DATABASE_URL;

  const missing = ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD"].filter(
    (key) => !env[key],
  );
  if (missing.length > 0) {
    throw new Error(
      `DATABASE_URL か、${missing.join("・")} を設定してください`,
    );
  }
  const user = encodeURIComponent(env.DB_USER);
  // パスワードには記号（@ / : など）が入りうるので、URL エンコードする
  const password = encodeURIComponent(env.DB_PASSWORD);
  const port = env.DB_PORT || "3306";
  const url = new URL(
    `mysql://${user}:${password}@${env.DB_HOST}:${port}/${encodeURIComponent(env.DB_NAME)}`,
  );
  if (env.DB_SSL_CA) {
    url.searchParams.set("sslcert", env.DB_SSL_CA);
    url.searchParams.set("sslaccept", "strict");
  }
  return url.toString();
}
