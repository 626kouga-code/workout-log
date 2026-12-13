import {
  Annotations,
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from "aws-cdk-lib";
import * as budgets from "aws-cdk-lib/aws-budgets";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as iam from "aws-cdk-lib/aws-iam";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as ses from "aws-cdk-lib/aws-ses";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import type { Construct } from "constructs";
import { NAMES } from "./config.js";

export type BaseStackProps = StackProps & {
  /** 予算アラートと監視の通知を受け取るメールアドレス */
  alertEmail?: string;
  /** SES の送信元（確認メールの From） */
  senderEmail?: string;
  /** SES のサンドボックスで送れるよう、確認しておく送信先 */
  recipientEmails?: string[];
};

/**
 * 常に残しておくもの（docs/12_aws-architecture.md）。手元から 1 回だけ作る（docs/13_aws-setup.md）。
 * 料金はほぼかからない。メールアドレスの確認が要るもの（SES・通知の購読）も、
 * 作り直すたびに確認のメールが届かないよう、こちらに置く。
 */
export class BaseStack extends Stack {
  constructor(scope: Construct, id: string, props: BaseStackProps) {
    super(scope, id, props);
    const { alertEmail, senderEmail, recipientEmails = [] } = props;
    if (!alertEmail || !senderEmail) {
      Annotations.of(this).addWarning(
        "alertEmail・senderEmail が指定されていません。このスタックをデプロイするときは -c で渡してください（docs/13_aws-setup.md）",
      );
    }

    // --- GitHub Actions から AWS に入るためのロール（OIDC。長期のアクセスキーは使わない） ---
    // OIDC プロバイダ（AWS が GitHub を信用するための登録）は、1 つのアカウントに 1 つしか作れない。
    // このアカウントには SNSアプリが作ったものがあるので、作らずに使う。ロールはアプリごとに分ける。
    // プロバイダがないアカウントでは、先に CLI で作る（docs/13_aws-setup.md）
    const githubOidcArn = `arn:aws:iam::${this.account}:oidc-provider/token.actions.githubusercontent.com`;
    const deployRole = new iam.Role(this, "DeployRole", {
      roleName: "workout-log-github-deploy",
      // 説明には日本語を使えない
      description:
        "Used by GitHub Actions (main branch) to create and delete the environment",
      maxSessionDuration: Duration.hours(2),
      assumedBy: new iam.WebIdentityPrincipal(githubOidcArn, {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": `repo:${NAMES.githubRepo}:ref:refs/heads/main`,
        },
      }),
    });
    // CDK のデプロイは、cdk bootstrap が作ったロールを借りて行う
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["sts:AssumeRole"],
        resources: [
          `arn:aws:iam::${this.account}:role/cdk-hnb659fds-*-${this.account}-${this.region}`,
        ],
      }),
    );

    // --- コンテナイメージの置き場所 ---
    const repository = new ecr.Repository(this, "Repository", {
      repositoryName: NAMES.repository,
      imageScanOnPush: true,
      lifecycleRules: [
        { description: "古いイメージは 5 つだけ残す", maxImageCount: 5 },
      ],
      removalPolicy: RemovalPolicy.DESTROY,
      emptyOnDelete: true,
    });
    repository.grantPullPush(deployRole);

    // --- 画像の置き場所（環境を消しても残せるよう、こちらに置く） ---
    const bucket = new s3.Bucket(this, "Images", {
      bucketName: NAMES.bucket(this.account, this.region),
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // 使われなかった画像の削除はアプリが行う（キーで見分けられないため、ライフサイクルルールでは消さない）
      lifecycleRules: [
        { abortIncompleteMultipartUploadAfter: Duration.days(1) },
      ],
      removalPolicy: RemovalPolicy.RETAIN,
    });
    // aws-down で「画像も消す」を選んだときに使う
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["s3:ListBucket"],
        resources: [bucket.bucketArn],
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["s3:DeleteObject"],
        resources: [bucket.arnForObjects("*")],
      }),
    );

    // aws-up でスナップショットを探す・aws-down で古いスナップショットを消す
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["rds:DescribeDBSnapshots"],
        resources: ["*"],
      }),
    );
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["rds:DeleteDBSnapshot"],
        resources: [`arn:aws:rds:${this.region}:${this.account}:snapshot:*`],
      }),
    );

    // aws-up で、環境がすでにあるか・公開 URL を調べる
    deployRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["cloudformation:DescribeStacks"],
        resources: [
          `arn:aws:cloudformation:${this.region}:${this.account}:stack/WorkoutLogEnv/*`,
        ],
      }),
    );

    // --- 通知（監視のアラーム。docs/10_operations.md） ---
    const topic = new sns.Topic(this, "Alerts", {
      topicName: NAMES.alertTopic,
    });
    if (alertEmail) {
      topic.addSubscription(new subscriptions.EmailSubscription(alertEmail));
    }

    // --- 予算アラート：使いすぎと消し忘れに気づく ---
    if (alertEmail) {
      const subscribers = [{ subscriptionType: "EMAIL", address: alertEmail }];
      new budgets.CfnBudget(this, "Budget", {
        budget: {
          budgetName: "workout-log-monthly",
          budgetType: "COST",
          timeUnit: "MONTHLY",
          budgetLimit: { amount: 10, unit: "USD" },
        },
        notificationsWithSubscribers: [
          {
            notification: {
              notificationType: "ACTUAL",
              comparisonOperator: "GREATER_THAN",
              threshold: 50,
              thresholdType: "PERCENTAGE",
            },
            subscribers,
          },
          {
            notification: {
              notificationType: "FORECASTED",
              comparisonOperator: "GREATER_THAN",
              threshold: 100,
              thresholdType: "PERCENTAGE",
            },
            subscribers,
          },
        ],
      });
    }

    // --- SES：送信元と、確認用の送信先（サンドボックスなので、送信先も確認が要る） ---
    // 送信元と送信先が同じアドレスのこともあるので、重複を除く（同じアドレスは 2 つ作れない）
    const emails = new Set(
      [senderEmail, ...recipientEmails].filter((e): e is string => Boolean(e)),
    );
    for (const [i, email] of [...emails].entries()) {
      new ses.EmailIdentity(this, `EmailIdentity${i}`, {
        identity: ses.Identity.email(email),
      });
    }

    new CfnOutput(this, "DeployRoleArn", { value: deployRole.roleArn });
    new CfnOutput(this, "RepositoryUri", { value: repository.repositoryUri });
    new CfnOutput(this, "BucketName", { value: bucket.bucketName });
  }
}
