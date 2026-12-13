// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildDatabaseUrl } from "./database-url.mjs";

const parts = {
  DB_HOST: "db.example.com",
  DB_PORT: "3306",
  DB_NAME: "workout_log",
  DB_USER: "admin",
  DB_PASSWORD: "p@ss/w:rd?#",
};

describe("buildDatabaseUrl", () => {
  it("DATABASE_URL があれば、そのまま使う", () => {
    expect(
      buildDatabaseUrl({ ...parts, DATABASE_URL: "mysql://u:p@localhost/app" }),
    ).toBe("mysql://u:p@localhost/app");
  });

  it("DB_* から組み立て、パスワードの記号を URL エンコードする", () => {
    const url = new URL(buildDatabaseUrl(parts));
    expect(url.hostname).toBe("db.example.com");
    expect(url.port).toBe("3306");
    expect(url.pathname).toBe("/workout_log");
    expect(decodeURIComponent(url.username)).toBe("admin");
    expect(decodeURIComponent(url.password)).toBe("p@ss/w:rd?#");
    expect(url.search).toBe("");
  });

  it("DB_PORT を省略したら 3306 にする", () => {
    const rest = { ...parts };
    delete rest.DB_PORT;
    // 3306 は mysql: の既定のポートではないので、URL に残る
    expect(new URL(buildDatabaseUrl(rest)).port).toBe("3306");
  });

  it("DB_SSL_CA があれば、Prisma の CLI も証明書を確かめて TLS で接続する", () => {
    const url = new URL(
      buildDatabaseUrl({ ...parts, DB_SSL_CA: "/app/certs/rds.pem" }),
    );
    expect(url.searchParams.get("sslcert")).toBe("/app/certs/rds.pem");
    expect(url.searchParams.get("sslaccept")).toBe("strict");
  });

  it("足りない環境変数があれば、名前を挙げてエラーにする", () => {
    expect(() => buildDatabaseUrl({ DB_HOST: "h" })).toThrow(
      "DB_NAME・DB_USER・DB_PASSWORD",
    );
  });
});
