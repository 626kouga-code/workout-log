import {
  CfnOutput,
  Duration,
  Fn,
  RemovalPolicy,
  Stack,
  type StackProps,
} from "aws-cdk-lib";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as actions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecr from "aws-cdk-lib/aws-ecr";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as rds from "aws-cdk-lib/aws-rds";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as sns from "aws-cdk-lib/aws-sns";
import type { Construct } from "constructs";
import { NAMES } from "./config.js";

export type EnvStackProps = StackProps & {
  /** ECR に置いたイメージのタグ（コミットの SHA） */
  imageTag: string;
  /** アプリの公開 URL（確認メールのリンクに使う）。作るまで分からないので、2 回目の deploy で渡す */
  appUrl: string;
  /** 確認メールの送信元（SES で確認したアドレス） */
  senderEmail: string;
  /** 指定したら、このスナップショットから DB を作る（前回 aws-down で取ったもの） */
  restoreSnapshot?: string;
};

const CONTAINER_PORT = 3000;

/**
 * 動作確認・発表のときだけ作り、終わったら消すもの（docs/12_aws-architecture.md）。
 * GitHub Actions の aws-up で作り、aws-down で消す。
 */
export class EnvStack extends Stack {
  constructor(scope: Construct, id: string, props: EnvStackProps) {
    super(scope, id, props);
    const { imageTag, appUrl, senderEmail, restoreSnapshot } = props;

    // --- ネットワーク：NAT Gateway は使わない（時間料金がかかるため） ---
    const vpc = new ec2.Vpc(this, "Vpc", {
      // 名前で指定すると、組み立てるときに AWS へ問い合わせずに済む（東京リージョンは a・c・d）
      availabilityZones: [`${this.region}a`, `${this.region}c`],
      natGateways: 0,
      subnetConfiguration: [
        { name: "public", subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 },
        {
          name: "db",
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
          cidrMask: 24,
        },
      ],
    });

    // --- DB：プライベートサブネットに置き、VPC の中（ALB とアプリのタスクだけ）からの接続だけを受け付ける ---
    const dbSecurityGroup = new ec2.SecurityGroup(this, "DbSecurityGroup", {
      vpc,
      description: "MySQL from inside the VPC",
      allowAllOutbound: false,
    });
    dbSecurityGroup.addIngressRule(
      ec2.Peer.ipv4(vpc.vpcCidrBlock),
      ec2.Port.tcp(3306),
      "app tasks",
    );
    const dbCommon = {
      instanceIdentifier: NAMES.dbInstance,
      engine: rds.DatabaseInstanceEngine.mysql({
        version: rds.MysqlEngineVersion.of("8.4", "8.4"),
      }),
      instanceType: ec2.InstanceType.of(
        ec2.InstanceClass.T4G,
        ec2.InstanceSize.MICRO,
      ),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [dbSecurityGroup],
      multiAz: false,
      allocatedStorage: 20,
      storageType: rds.StorageType.GP3,
      storageEncrypted: true,
      backupRetention: Duration.days(1),
      deletionProtection: false,
      // 消すときは最終スナップショットを取る。次の aws-up で復元できる
      removalPolicy: RemovalPolicy.SNAPSHOT,
    };
    const db = restoreSnapshot
      ? new rds.DatabaseInstanceFromSnapshot(this, "Database", {
          ...dbCommon,
          snapshotIdentifier: restoreSnapshot,
          // 前の環境の秘密情報は消えているので、新しいパスワードを作って設定し直す
          credentials: rds.SnapshotCredentials.fromGeneratedSecret(
            NAMES.dbUser,
          ),
        })
      : new rds.DatabaseInstance(this, "Database", {
          ...dbCommon,
          databaseName: NAMES.dbName,
          credentials: rds.Credentials.fromGeneratedSecret(NAMES.dbUser),
        });
    const dbSecret = db.secret!;

    // --- Base スタックのもの（決まった名前で参照する） ---
    const repository = ecr.Repository.fromRepositoryName(
      this,
      "Repository",
      NAMES.repository,
    );
    const bucket = s3.Bucket.fromBucketName(
      this,
      "Images",
      NAMES.bucket(this.account, this.region),
    );
    const alerts = sns.Topic.fromTopicArn(
      this,
      "Alerts",
      `arn:aws:sns:${this.region}:${this.account}:${NAMES.alertTopic}`,
    );

    // --- ロール ---
    // ECS が ALB・セキュリティグループ・証明書などを作るためのロール
    const infrastructureRole = new iam.Role(this, "InfrastructureRole", {
      assumedBy: new iam.ServicePrincipal("ecs.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "service-role/AmazonECSInfrastructureRoleforExpressGatewayServices",
        ),
      ],
    });
    // タスクを起動するためのロール：イメージの取得、ログの書き込み、DB のパスワードの読み取り
    const executionRole = new iam.Role(this, "ExecutionRole", {
      assumedBy: new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "service-role/AmazonECSTaskExecutionRolePolicy",
        ),
      ],
    });
    dbSecret.grantRead(executionRole);
    // アプリが使うロール：決まったバケットの読み書きと、メールの送信だけ
    const taskRole = new iam.Role(this, "TaskRole", {
      assumedBy: new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
    });
    bucket.grantReadWrite(taskRole);
    bucket.grantDelete(taskRole);
    taskRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ["ses:SendEmail", "ses:SendRawEmail"],
        resources: [`arn:aws:ses:${this.region}:${this.account}:identity/*`],
      }),
    );

    // --- アプリ（ECS Express Mode） ---
    const logGroup = new logs.LogGroup(this, "AppLogs", {
      logGroupName: NAMES.logGroup,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const cluster = new ecs.CfnCluster(this, "Cluster", {
      clusterName: NAMES.cluster,
    });
    const env = {
      APP_URL: appUrl,
      AWS_REGION: this.region,
      S3_BUCKET: bucket.bucketName,
      S3_REGION: this.region,
      MAIL_TRANSPORT: "ses",
      MAIL_FROM: `Workout Log <${senderEmail}>`,
      DB_HOST: db.dbInstanceEndpointAddress,
      DB_PORT: db.dbInstanceEndpointPort,
      DB_NAME: NAMES.dbName,
    };
    const service = new ecs.CfnExpressGatewayService(this, "Service", {
      serviceName: NAMES.service,
      cluster: cluster.ref,
      infrastructureRoleArn: infrastructureRole.roleArn,
      executionRoleArn: executionRole.roleArn,
      taskRoleArn: taskRole.roleArn,
      // CloudFormation ではまだ ARM（Graviton）を選べないため、x86 で動かす（docs/12_aws-architecture.md）
      cpu: "512",
      memory: "1024",
      healthCheckPath: "/api/health",
      networkConfiguration: {
        // パブリックサブネットを渡すと、インターネット向けの ALB ができ、タスクにパブリック IP が付く
        subnets: vpc.publicSubnets.map((s) => s.subnetId),
      },
      scalingTarget: { minTaskCount: 1, maxTaskCount: 2 },
      primaryContainer: {
        image: `${repository.repositoryUri}:${imageTag}`,
        containerPort: CONTAINER_PORT,
        environment: Object.entries(env).map(([name, value]) => ({
          name,
          value,
        })),
        // RDS が作る秘密情報（JSON）から、キーごとに環境変数で渡す
        secrets: [
          { name: "DB_USER", valueFrom: `${dbSecret.secretArn}:username::` },
          {
            name: "DB_PASSWORD",
            valueFrom: `${dbSecret.secretArn}:password::`,
          },
        ],
        awsLogsConfiguration: {
          logGroup: logGroup.logGroupName,
          logStreamPrefix: "app",
        },
      },
    });
    // サービスを消してから DB・ロール・ネットワークを消す（逆順だと、動いているタスクが残る）
    service.node.addDependency(db, infrastructureRole, executionRole, taskRole);

    // --- 監視（docs/10_operations.md） ---
    const alarm = (id: string, props: cloudwatch.AlarmProps) =>
      new cloudwatch.Alarm(this, id, props).addAlarmAction(
        new actions.SnsAction(alerts),
      );
    // ALB の ARN（…:loadbalancer/app/名前/ID）から、メトリクスの次元（app/名前/ID）を取り出す
    const loadBalancer = Fn.select(
      1,
      Fn.split(
        "loadbalancer/",
        service.attrEcsManagedResourceArnsIngressPathLoadBalancerArn,
      ),
    );
    // ターゲットグループの ARN（…:targetgroup/名前/ID）から「targetgroup/名前/ID」を取り出す
    const targetGroup = Fn.select(
      5,
      Fn.split(
        ":",
        Fn.select(
          0,
          service.attrEcsManagedResourceArnsIngressPathTargetGroupArns,
        ),
      ),
    );
    alarm("Alb5xx", {
      alarmDescription: "ALB の 5xx 応答が 5 分間に 10 件以上",
      metric: new cloudwatch.Metric({
        namespace: "AWS/ApplicationELB",
        metricName: "HTTPCode_Target_5XX_Count",
        dimensionsMap: { LoadBalancer: loadBalancer },
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
      threshold: 10,
      evaluationPeriods: 1,
      comparisonOperator:
        cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    alarm("NoHealthyTask", {
      alarmDescription: "正常なタスクが 0（起動に失敗し続けている）",
      metric: new cloudwatch.Metric({
        namespace: "AWS/ApplicationELB",
        metricName: "HealthyHostCount",
        dimensionsMap: {
          LoadBalancer: loadBalancer,
          TargetGroup: targetGroup,
        },
        statistic: "Minimum",
        period: Duration.minutes(1),
      }),
      threshold: 1,
      evaluationPeriods: 5,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    });

    const errorFilter = logGroup.addMetricFilter("ErrorLogs", {
      // アプリは console.error でエラーを出す。Next.js のエラー表示（"Error"）を数える
      filterPattern: logs.FilterPattern.anyTerm("Error", "ERROR"),
      metricNamespace: "WorkoutLog",
      metricName: "ErrorLogCount",
      metricValue: "1",
      defaultValue: 0,
    });
    alarm("ErrorLogs", {
      alarmDescription: "アプリの ERROR ログが 5 分間に 5 件以上",
      metric: errorFilter.metric({
        statistic: "Sum",
        period: Duration.minutes(5),
      }),
      threshold: 5,
      evaluationPeriods: 1,
      comparisonOperator:
        cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    alarm("DbCpu", {
      alarmDescription: "RDS の CPU 使用率 80% 以上が 10 分続く",
      metric: db.metricCPUUtilization({ period: Duration.minutes(5) }),
      threshold: 80,
      evaluationPeriods: 2,
    });
    alarm("DbStorage", {
      alarmDescription: "RDS の空き容量が 2GB 未満",
      metric: db.metricFreeStorageSpace({ period: Duration.minutes(5) }),
      threshold: 2 * 1024 ** 3,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
    });

    new CfnOutput(this, "AppEndpoint", { value: service.attrEndpoint });
    new CfnOutput(this, "DbInstanceIdentifier", { value: NAMES.dbInstance });
    // aws-up をやり直すとき、DB を作り直さないよう、作ったときの指定を覚えておく
    new CfnOutput(this, "RestoredFrom", { value: restoreSnapshot ?? "none" });
  }
}
