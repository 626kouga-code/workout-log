import "server-only";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import nodemailer, { type Transporter } from "nodemailer";

type Env = Record<string, string | undefined>;

/**
 * メールの送り方（Nodemailer の設定）を環境変数から決める。
 * - MAIL_TRANSPORT=ses：AWS SES の API で送る（本番）。認証は ECS のタスクロールの権限を使うので、
 *   キーやパスワードは持たない。リージョンは AWS_REGION を使う（docs/12_aws-architecture.md）
 * - それ以外：SMTP で送る。ローカル・CI は Mailpit（受信箱は http://localhost:8025）
 */
export function transportOptions(env: Env) {
  if (env.MAIL_TRANSPORT === "ses") {
    return { SES: { sesClient: new SESv2Client({}), SendEmailCommand } };
  }
  const host = env.SMTP_HOST;
  if (!host) throw new Error("SMTP_HOST が設定されていません（.env を確認）");
  const user = env.SMTP_USER;
  return {
    host,
    port: Number(env.SMTP_PORT ?? 587),
    // true なら最初から TLS で接続する
    secure: env.SMTP_SECURE === "true",
    // Mailpit は認証なし
    auth: user ? { user, pass: env.SMTP_PASS ?? "" } : undefined,
  };
}

let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  transporter ??= nodemailer.createTransport(transportOptions(process.env));
  return transporter;
}

export async function sendMail(message: {
  to: string;
  subject: string;
  text: string;
}): Promise<void> {
  const from = process.env.MAIL_FROM;
  if (!from) throw new Error("MAIL_FROM が設定されていません（.env を確認）");
  await getTransporter().sendMail({ from, ...message });
}
