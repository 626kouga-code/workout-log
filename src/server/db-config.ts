import { readFileSync } from "node:fs";

/** mariadb ドライバーに渡す接続設定（使う項目だけ） */
export type DbPoolConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  allowPublicKeyRetrieval: boolean;
  /** TLS で接続するときだけ付ける。サーバーの証明書を CA で確かめる */
  ssl?: { ca: string; rejectUnauthorized: true };
};

/**
 * DATABASE_URL（mysql://user:pass@host:port/db）を mariadb ドライバーの設定に変換する。
 *
 * MySQL 8.4 の標準の認証方式（caching_sha2_password）は、MySQL の再起動などで
 * 認証のキャッシュが消えると、暗号化していない接続ではサーバーの公開鍵が必要になる。
 * allowPublicKeyRetrieval を付けないと、DB が復旧してもアプリが再接続できなくなる。
 *
 * sslCa（CA 証明書の中身）を渡すと TLS で接続する。AWS の RDS は暗号化していない接続を
 * 受け付けないため、本番では RDS の CA 証明書を渡す（docs/12_aws-architecture.md）。
 */
export function toPoolConfig(
  databaseUrl: string,
  sslCa?: string,
): DbPoolConfig {
  const url = new URL(databaseUrl);
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    allowPublicKeyRetrieval: true,
    ...(sslCa ? { ssl: { ca: sslCa, rejectUnauthorized: true } } : {}),
  };
}

/** 環境変数 DB_SSL_CA（CA 証明書のファイルのパス）があれば、その中身を読む。ローカル・CI では使わない */
export function readSslCa(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const path = env.DB_SSL_CA;
  return path ? readFileSync(path, "utf8") : undefined;
}
