// @vitest-environment node
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readSslCa, toPoolConfig } from "./db-config";

describe("toPoolConfig", () => {
  it("接続文字列を分解する", () => {
    expect(
      toPoolConfig("mysql://workout:workout@localhost:3306/workout_log"),
    ).toEqual({
      host: "localhost",
      port: 3306,
      user: "workout",
      password: "workout",
      database: "workout_log",
      allowPublicKeyRetrieval: true,
    });
  });

  it("ポートを省略したら 3306 にする", () => {
    expect(toPoolConfig("mysql://u:p@db.example.com/app").port).toBe(3306);
  });

  it("パスワードの記号（URL エンコード済み）を元に戻す", () => {
    expect(toPoolConfig("mysql://u:p%40ss%2Fw@localhost/app").password).toBe(
      "p@ss/w",
    );
  });

  it("CA 証明書を渡したときだけ TLS で接続し、証明書を確かめる", () => {
    expect(toPoolConfig("mysql://u:p@localhost/app").ssl).toBeUndefined();
    expect(toPoolConfig("mysql://u:p@localhost/app", "PEM").ssl).toEqual({
      ca: "PEM",
      rejectUnauthorized: true,
    });
  });
});

describe("readSslCa", () => {
  it("DB_SSL_CA がなければ何も読まない", () => {
    expect(readSslCa({})).toBeUndefined();
  });

  it("DB_SSL_CA のファイルの中身を返す", () => {
    const path = join(mkdtempSync(join(tmpdir(), "ca-")), "ca.pem");
    writeFileSync(path, "-----BEGIN CERTIFICATE-----");
    expect(readSslCa({ DB_SSL_CA: path })).toBe("-----BEGIN CERTIFICATE-----");
  });
});
