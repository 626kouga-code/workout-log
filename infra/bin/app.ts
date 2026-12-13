/**
 * AWS の環境（docs/12_aws-architecture.md）。値は -c（context）で渡す。
 * メールアドレスは公開リポジトリに書かないよう、ファイルには置かない（docs/13_aws-setup.md）。
 *
 * - WorkoutLogBase：手元から 1 回だけ作る
 *     npx cdk deploy WorkoutLogBase -c alertEmail=… -c senderEmail=… -c recipientEmails=a@…,b@…
 * - WorkoutLogEnv：GitHub Actions の aws-up / aws-down で作る・消す
 */
import { App } from "aws-cdk-lib";
import { BaseStack } from "../lib/base-stack.js";
import { EnvStack } from "../lib/env-stack.js";

const app = new App();
const context = (key: string): string | undefined => {
  const value = app.node.tryGetContext(key);
  return typeof value === "string" && value !== "" ? value : undefined;
};
// アカウントは決めない（デプロイするときの認証情報のアカウントになる）。
// 決めると、組み立てるときに AWS へ問い合わせが要り、CI のテストで組み立てられなくなる
const env = { region: "ap-northeast-1" };

new BaseStack(app, "WorkoutLogBase", {
  env,
  alertEmail: context("alertEmail"),
  senderEmail: context("senderEmail"),
  recipientEmails: context("recipientEmails")?.split(","),
});

new EnvStack(app, "WorkoutLogEnv", {
  env,
  // aws-down（cdk destroy）でも組み立てられるよう、仮の値を持たせる
  imageTag: context("imageTag") ?? "latest",
  appUrl: context("appUrl") ?? "https://example.invalid",
  senderEmail: context("senderEmail") ?? "no-reply@example.invalid",
  restoreSnapshot: context("restoreSnapshot"),
});
