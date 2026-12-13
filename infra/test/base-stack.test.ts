import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { BaseStack } from "../lib/base-stack.js";

function synth(emails: boolean) {
  const app = new App();
  const stack = new BaseStack(app, "Base", {
    env: { region: "ap-northeast-1" },
    ...(emails
      ? {
          alertEmail: "alert@example.com",
          senderEmail: "sender@example.com",
          recipientEmails: ["friend@example.com"],
        }
      : {}),
  });
  return Template.fromStack(stack);
}

const template = synth(true);

describe("WorkoutLogBase", () => {
  it("GitHub Actions のロールは、このリポジトリの main ブランチからだけ使える", () => {
    template.hasResourceProperties("AWS::IAM::Role", {
      RoleName: "workout-log-github-deploy",
      AssumeRolePolicyDocument: {
        Statement: [
          Match.objectLike({
            Action: "sts:AssumeRoleWithWebIdentity",
            Condition: {
              StringEquals: {
                "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
                "token.actions.githubusercontent.com:sub":
                  "repo:626kouga-code@318127215/workout-log@1467692408:ref:refs/heads/main",
              },
            },
          }),
        ],
      },
    });
  });

  it("OIDC プロバイダは作らず、アカウントにあるものを使う（1 つのアカウントに 1 つしか作れないため）", () => {
    template.resourceCountIs("AWS::IAM::OIDCProvider", 0);
    template.resourceCountIs("Custom::AWSCDKOpenIdConnectProvider", 0);
    const [role] = Object.values(
      template.findResources("AWS::IAM::Role", {
        Properties: { RoleName: "workout-log-github-deploy" },
      }),
    );
    const principal = JSON.stringify(
      role.Properties.AssumeRolePolicyDocument.Statement[0].Principal,
    );
    expect(principal).toContain(
      ":oidc-provider/token.actions.githubusercontent.com",
    );
  });

  it("画像のバケットは非公開で、環境を消しても残す", () => {
    template.hasResource("AWS::S3::Bucket", {
      DeletionPolicy: "Retain",
      Properties: Match.objectLike({
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
      }),
    });
  });

  it("イメージは 5 つだけ残す", () => {
    const [repo] = Object.values(
      template.findResources("AWS::ECR::Repository"),
    );
    const policy = JSON.parse(
      repo.Properties.LifecyclePolicy.LifecyclePolicyText,
    );
    expect(policy.rules[0].selection).toMatchObject({
      countType: "imageCountMoreThan",
      countNumber: 5,
    });
  });

  it("月 10 ドルの予算アラートと、SES の送信元・送信先の確認を作る", () => {
    template.hasResourceProperties("AWS::Budgets::Budget", {
      Budget: Match.objectLike({
        BudgetLimit: { Amount: 10, Unit: "USD" },
        TimeUnit: "MONTHLY",
      }),
    });
    template.resourceCountIs("AWS::SES::EmailIdentity", 2);
    template.resourceCountIs("AWS::SNS::Subscription", 1);
  });

  it("送信元と送信先が同じアドレスなら、SES の確認は 1 つだけ作る", () => {
    const app = new App();
    const same = Template.fromStack(
      new BaseStack(app, "Same", {
        env: { region: "ap-northeast-1" },
        alertEmail: "me@example.com",
        senderEmail: "me@example.com",
        recipientEmails: ["me@example.com", "friend@example.com"],
      }),
    );
    same.resourceCountIs("AWS::SES::EmailIdentity", 2);
  });

  it("メールアドレスを渡さなければ、メールに関わるものは作らない", () => {
    const bare = synth(false);
    bare.resourceCountIs("AWS::Budgets::Budget", 0);
    bare.resourceCountIs("AWS::SES::EmailIdentity", 0);
    bare.resourceCountIs("AWS::SNS::Subscription", 0);
  });
});
