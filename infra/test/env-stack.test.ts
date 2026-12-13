import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { describe, expect, it } from "vitest";
import { EnvStack } from "../lib/env-stack.js";

function synth(restoreSnapshot?: string) {
  const app = new App();
  const stack = new EnvStack(app, "Env", {
    env: { region: "ap-northeast-1" },
    imageTag: "abc123",
    appUrl: "https://app.example.com",
    senderEmail: "sender@example.com",
    restoreSnapshot,
  });
  return Template.fromStack(stack);
}

const template = synth();

/** CloudFormation の値（文字列か Fn::Join など）を、比べやすい 1 本の文字列にする */
const flat = (value: unknown) => JSON.stringify(value);

describe("WorkoutLogEnv", () => {
  it("NAT Gateway を作らない（時間料金がかかるため）", () => {
    template.resourceCountIs("AWS::EC2::NatGateway", 0);
  });

  it("DB は外から見えず、VPC の中からの 3306 番だけを受け付け、消すときはスナップショットを取る", () => {
    template.hasResource("AWS::RDS::DBInstance", {
      DeletionPolicy: "Snapshot",
      Properties: Match.objectLike({
        Engine: "mysql",
        EngineVersion: "8.4",
        DBInstanceClass: "db.t4g.micro",
        MultiAZ: false,
        PubliclyAccessible: false,
        StorageEncrypted: true,
        DeletionProtection: false,
      }),
    });
    const groups = template.findResources("AWS::EC2::SecurityGroup", {
      Properties: { GroupDescription: "MySQL from inside the VPC" },
    });
    const [db] = Object.values(groups);
    expect(db.Properties.SecurityGroupIngress).toHaveLength(1);
    expect(db.Properties.SecurityGroupIngress[0]).toMatchObject({
      IpProtocol: "tcp",
      FromPort: 3306,
      ToPort: 3306,
    });
    expect(flat(db.Properties.SecurityGroupIngress[0].CidrIp)).toContain(
      "CidrBlock",
    );
  });

  it("アプリは 0.5 vCPU・1GB、ポート 3000、/api/health で確かめ、1〜2 タスクで動く", () => {
    template.hasResourceProperties("AWS::ECS::ExpressGatewayService", {
      Cpu: "512",
      Memory: "1024",
      HealthCheckPath: "/api/health",
      ScalingTarget: { MinTaskCount: 1, MaxTaskCount: 2 },
      PrimaryContainer: Match.objectLike({ ContainerPort: 3000 }),
    });
  });

  it("イメージのタグ・公開 URL・送信元を環境変数で渡し、SES の API で送る", () => {
    const [service] = Object.values(
      template.findResources("AWS::ECS::ExpressGatewayService"),
    );
    const container = service.Properties.PrimaryContainer;
    expect(flat(container.Image)).toContain(":abc123");
    const env = Object.fromEntries(
      container.Environment.map((e: { Name: string; Value: unknown }) => [
        e.Name,
        e.Value,
      ]),
    );
    expect(env).toMatchObject({
      APP_URL: "https://app.example.com",
      MAIL_TRANSPORT: "ses",
      MAIL_FROM: "Workout Log <sender@example.com>",
      DB_NAME: "workout_log",
    });
    expect(Object.keys(env)).not.toContain("DB_PASSWORD");
  });

  it("DB のユーザー名とパスワードは、秘密情報からキーごとに渡す", () => {
    const [service] = Object.values(
      template.findResources("AWS::ECS::ExpressGatewayService"),
    );
    const secrets = service.Properties.PrimaryContainer.Secrets;
    expect(secrets.map((s: { Name: string }) => s.Name)).toEqual([
      "DB_USER",
      "DB_PASSWORD",
    ]);
    expect(flat(secrets[0].ValueFrom)).toContain(":username::");
    expect(flat(secrets[1].ValueFrom)).toContain(":password::");
  });

  it("アプリのロールは、決まったバケットの読み書きとメールの送信だけ", () => {
    const [service] = Object.values(
      template.findResources("AWS::ECS::ExpressGatewayService"),
    );
    const taskRoleId = service.Properties.TaskRoleArn["Fn::GetAtt"][0];
    const policies = Object.values(
      template.findResources("AWS::IAM::Policy"),
    ).filter((p) =>
      p.Properties.Roles.some((r: { Ref: string }) => r.Ref === taskRoleId),
    );
    const statements = policies.flatMap(
      (p) => p.Properties.PolicyDocument.Statement,
    );
    const actions = statements.flatMap((s: { Action: string | string[] }) =>
      [s.Action].flat(),
    );
    expect(actions.every((a: string) => /^(s3|ses):/.test(a))).toBe(true);
    for (const s of statements) {
      // どのバケット・どの操作でもよい、という "*" は使わない
      expect(s.Resource).not.toBe("*");
      expect([s.Action].flat()).not.toContain("s3:*");
    }
    expect(flat(statements)).toContain("workout-log-images-");
  });

  it("ログは 7 日だけ残し、監視のアラームを 5 つ置いて通知する", () => {
    template.hasResourceProperties("AWS::Logs::LogGroup", {
      LogGroupName: "/workout-log/app",
      RetentionInDays: 7,
    });
    const alarms = Object.values(
      template.findResources("AWS::CloudWatch::Alarm"),
    );
    expect(alarms).toHaveLength(5);
    for (const alarm of alarms) {
      expect(flat(alarm.Properties.AlarmActions)).toContain(
        "workout-log-alerts",
      );
    }
  });

  it("スナップショットを指定したら、そこから DB を作り、新しいパスワードを設定する", () => {
    const restored = synth("workout-log-db-final");
    restored.hasResourceProperties("AWS::RDS::DBInstance", {
      DBSnapshotIdentifier: "workout-log-db-final",
      MasterUserPassword: Match.anyValue(),
    });
  });
});
