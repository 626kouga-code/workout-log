# AWS 構成

[目次に戻る](README.md)

Workout Log を AWS に公開するための構成。環境は動作確認・発表のときだけ作り、終わったら全部消す。

## 構成図

```mermaid
flowchart LR
    User[利用者のブラウザ] -->|HTTPS| ALB

    subgraph VPC
        subgraph Public[パブリックサブネット]
            ALB[ALB<br/>Express Mode が自動作成]
            App[ECS Fargate<br/>Next.js コンテナ]
        end
        subgraph Private[プライベートサブネット]
            RDS[(RDS for MySQL)]
        end
    end

    ALB --> App
    App --> RDS
    App --> S3[(S3<br/>投稿画像・アイコン)]
    App --> SES[SES<br/>確認メール]
    App --> SM[Secrets Manager<br/>DB パスワード等]
    ECR[ECR<br/>コンテナイメージ] -.-> App
    App -.-> CW[CloudWatch<br/>ログ・アラーム]
```

## なぜこの構成か

- **ECS Express Mode を使う**：当初は App Runner を予定していたが、App Runner は 2026-04-30 に新規利用者の受付を終了していた（[AWS 公式](https://docs.aws.amazon.com/ja_jp/apprunner/latest/dg/apprunner-availability-change.html)）。AWS が後継として勧める ECS Express Mode にした。コンテナイメージを指定するだけで、Fargate のサービス・ALB・HTTPS の URL・自動スケールを用意してくれる。Express Mode 自体の料金はかからず、Fargate と ALB などの利用料だけがかかる（[ECS Express Mode](https://docs.aws.amazon.com/ja_jp/AmazonECS/latest/developerguide/express-service-overview.html)）
- **SNSアプリとの違い**：SNSアプリは CloudFront＋S3（フロント）と、自分で組んだ ECS Fargate・ALB・NAT Gateway（API）の構成だった。このアプリは Next.js が画面と API を 1 つのコンテナで返すので、フロントを別に配信する CloudFront＋S3 は使わない。ALB などは Express Mode に任せる
- **NAT Gateway を使わない**：Fargate のタスクをパブリックサブネットに置き、外部（S3・SES・ECR など）へ直接出られるようにする。NAT Gateway の時間料金がかからない。Express Mode にパブリックサブネットを渡すと、インターネット向けの ALB ができ、タスクにパブリック IP が付く。タスクのセキュリティグループは Express Mode が作り、ALB からの通信だけを受け付ける
- **DB だけはプライベートに置く**：RDS はプライベートサブネットに置き、パブリック IP を持たせない。接続は VPC の中（ALB とアプリのタスクしかない）からの 3306 番だけを受け付ける。Express Mode が作るタスクのセキュリティグループは、作るまで ID が分からないため、VPC の範囲で絞る
- **作って消す前提**：動作確認のときだけ使うので、常時稼働の冗長化（複数 AZ の RDS など）はしない

## 各サービスの役割と設定

| サービス | 設定 | 備考 |
| --- | --- | --- |
| ECS Express Mode（Fargate） | Next.js のコンテナ 1 タスク（最小 1・最大 2）。x86。CPU 0.5 vCPU・メモリ 1GB から始める。起動時にマイグレーションと初期データの投入を流す（`scripts/start.mjs`） | ヘルスチェックは `/api/health`（DB に接続できるかも確かめる） |
| ALB | Express Mode が自動で作る。HTTPS（AWS が付ける URL） | ドメインは取らない |
| RDS for MySQL | MySQL 8.4、最小クラス（Graviton の burstable）、単一 AZ、ストレージ 20GB、自動バックアップ 1 日 | 削除保護は付けない（作って消すため）。消すときは最終スナップショットを取る。アプリからは TLS で接続し、RDS の CA 証明書で相手を確かめる |
| S3 | 非公開のバケット 1 つ。画像は署名付き URL（期限付きの URL）で表示する | 投稿に使われなかった画像は 24 時間後にアプリが削除する（画像のキーでは使われているかを見分けられないので、ライフサイクルルールでは消さない）。環境を消しても残せるよう、常に残すスタックに置く |
| SES | 送信元は検証した個人のメールアドレス。サンドボックスのまま使い、送信先の関係者のアドレスも 1 件ずつ検証する。SMTP ではなく API で送り、タスクロールの権限を使う（パスワードを持たない） | 本番利用の申請はしない |
| ECR | コンテナイメージの置き場所。古いイメージは 5 つだけ残す | |
| Secrets Manager | DB のパスワード | タスクの起動時に環境変数として渡す |
| CloudWatch | ログ（7 日保存）とアラーム、通知用の Amazon SNS トピック | [運用](10_operations.md)。通知のトピックは常に残すスタックに置く（作り直すたびに購読の確認メールが届かないように） |

**CPU の種類**：当初は料金の安い ARM（Graviton）にする予定だった。Express Mode 自体は ARM に対応したが、CloudFormation（CDK）の `AWS::ECS::ExpressGatewayService` にはまだ CPU の種類を選ぶ項目がない（2026-12 時点）。数時間しか動かさないので料金の差は小さく、すべてを CDK で作れることを優先して x86 にした。CloudFormation が対応したら ARM に切り替える。

### 権限

| ロール | 使う人 | できること |
| --- | --- | --- |
| タスクロール | アプリ | 決まった S3 バケットの読み書きと削除、SES の送信だけ |
| タスク実行ロール | ECS | イメージの取得、ログの書き込み、DB の秘密情報の読み取り |
| インフラロール | ECS Express Mode | ALB・セキュリティグループ・証明書などを作る（AWS 管理ポリシー `AmazonECSInfrastructureRoleforExpressGatewayServices`） |
| デプロイ用ロール | GitHub Actions | OIDC 連携で、このリポジトリの main ブランチからだけ使える（GitHub が送る `sub` はユーザーとリポジトリの ID 入りの形式なので、同じ名前でリポジトリを作り直されても入れない）。OIDC プロバイダはアカウントに 1 つしか作れないので、SNSアプリと共有する（ロールはアプリごとに別）。CDK のデプロイ（`cdk bootstrap` が作ったロールを借りる）、ECR へのイメージの登録、スナップショットの検索と削除、画像の削除 |

長期のアクセスキーはどこにも保存しない。

## 作成と削除

- 構築には **AWS CDK（TypeScript）** を使う（[infra/](../infra/)）。アプリと同じ言語で書け、型の補完が効くため。Express Mode のサービスも CDK の `CfnExpressGatewayService` で作れる
- 手順は GitHub Actions の手動ワークフローにまとめる（[CI/CD](09_ci-cd.md#cd手動デプロイ)）。最初に 1 回だけ手元でやること（AWS アカウントの準備など）は [AWS の準備](13_aws-setup.md)

スタックは 2 つに分ける。

| スタック | 中身 | 作り方 |
| --- | --- | --- |
| `WorkoutLogBase`（常に残す） | GitHub Actions のデプロイ用ロール（OIDC プロバイダはアカウントにあるものを使う）、ECR、S3（画像）、通知の SNS トピック、予算アラート、SES の送信元・送信先の確認 | 手元から 1 回だけ作る。料金はほぼかからない |
| `WorkoutLogEnv`（作って消す） | VPC、RDS、Express Mode のサービス（ALB などは Express Mode が作る）、ロール、ログ、アラーム | `aws-up` で作り、`aws-down` で消す |

2 つのスタックの間では値を受け渡さず、決まった名前（`infra/lib/config.ts`）で参照する。CloudFormation のエクスポートでつなぐと、Env があるあいだ Base を変更できなくなるため。

**公開 URL（`APP_URL`）**：確認メールのリンクに使うが、Express Mode の URL はサービスを作るまで分からない。`aws-up` はいったん仮の URL で作り、出てきた URL を渡してもう一度デプロイする（2 回目は環境変数が変わるだけ）。

URL は `https://wo-<ランダムな英数字>.ecs.ap-northeast-1.on.aws` の形で、**環境を作り直すたびに変わる**（スナップショットから復元してもデータは戻るが、URL は新しくなる）。人に渡すときは、その回の `aws-up` の Summary に出た URL を使う。

**やり直し**：環境があるときに `aws-up` を流すと、イメージだけを入れ替える。DB を作ったときの指定（どのスナップショットから作ったか）はスタックの出力に残してあり、同じ指定でデプロイするので、DB は作り直されない。

| 操作 | 内容 | 所要時間の目安 |
| --- | --- | --- |
| 作る（`aws-up`） | ネットワーク・RDS・S3・ECR などを作り、イメージを置いてサービスを起動する。マイグレーションはコンテナの起動時に流れる | RDS の作成に時間がかかるため 20〜30 分（実測：新しい DB で 27 分、復元で 28 分） |
| 消す（`aws-down`） | 最終スナップショットを取り、全部消す | 10〜20 分（実測：14 分） |

`aws-down` のあとに残るもの（実際に確かめた）：

- スタック `WorkoutLogBase` と `CDKToolkit`（中身は上の表のとおり）
- DB の手動スナップショット（新しい 2 つまで。それより古いものは `aws-down` が消す）
- ALB・ターゲットグループ・セキュリティグループ・ECS クラスタ・ロググループ・DB のシークレットは残らない

- 消し忘れを防ぐため、AWS Budgets で月の予算アラート（例：$10）を設定する。これだけは環境を消しても残す
- 発表の前日までに一度作って動作を確かめ、当日はその環境を使う

## 費用の目安

東京リージョンの時間料金から見積もった概算（2026-12 時点）。初回の構築のあとに、実際の請求額で確かめて書き直す。

| もの | 1 時間あたり |
| --- | --- |
| Fargate（x86、0.5 vCPU・1GB） | 約 $0.03 |
| ALB | 約 $0.03（LCU を含む） |
| RDS（db.t4g.micro、単一 AZ） | 約 $0.03 |
| パブリック IPv4 アドレス（ALB 2・タスク 1） | 約 $0.015 |
| 合計 | **約 $0.10** |

| ケース | 費用の目安 |
| --- | --- |
| 1 回の動作確認（約 3 時間） | 約 $0.3 |
| 発表の前後で 1 日置いた場合 | 約 $2.5 |
| 環境がないとき | スナップショットの保存料金、S3 に残した画像、ECR のイメージ（いずれも月 $1 未満） |

## 今後の選択肢

- 常時公開にする場合は、RDS の常時稼働費が大きいので、EC2 1 台にまとめる構成と費用を比べ直す
- 独自ドメインを取る場合は、Route 53 と ACM の証明書を追加し、SES の送信元も独自ドメインにする
