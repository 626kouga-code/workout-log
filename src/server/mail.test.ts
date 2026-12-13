// @vitest-environment node
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { transportOptions } = await import("./mail");

describe("transportOptions", () => {
  it("MAIL_TRANSPORT=ses なら SES の API で送る（キーやパスワードは持たない）", () => {
    const options = transportOptions({
      MAIL_TRANSPORT: "ses",
      SMTP_HOST: "localhost",
    });
    const { SES } = options as {
      SES: { sesClient: unknown; SendEmailCommand: unknown };
    };
    expect(SES.sesClient).toBeInstanceOf(SESv2Client);
    expect(SES.SendEmailCommand).toBe(SendEmailCommand);
  });

  it("それ以外は SMTP で送る。ユーザー名がなければ認証しない（Mailpit）", () => {
    expect(
      transportOptions({ SMTP_HOST: "localhost", SMTP_PORT: "1025" }),
    ).toEqual({
      host: "localhost",
      port: 1025,
      secure: false,
      auth: undefined,
    });
  });

  it("SMTP のユーザー名があれば認証する", () => {
    expect(
      transportOptions({
        SMTP_HOST: "smtp.example.com",
        SMTP_USER: "u",
        SMTP_PASS: "p",
      }),
    ).toMatchObject({ port: 587, auth: { user: "u", pass: "p" } });
  });

  it("SMTP で送るのに SMTP_HOST がなければエラーにする", () => {
    expect(() => transportOptions({})).toThrow("SMTP_HOST");
  });
});
