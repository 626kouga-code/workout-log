# AWS の準備（最初に 1 回だけ）

[目次に戻る](README.md)

AWS に環境を作る前に、手元から 1 回だけ行う手順。構成は [AWS 構成](12_aws-architecture.md)、環境を作る・消す手順は [CI/CD](09_ci-cd.md#cd手動デプロイ)。

ここで作る `WorkoutLogBase` スタックは、環境を消しても残しておく（料金はほぼかからない）。メールアドレスは公開リポジトリに書かないよう、ファイルには置かず、コマンドの引数で渡す。

## 必要なもの

- AWS アカウント（ルートユーザーには MFA を設定し、普段は使わない）
- 管理者の権限を持つユーザー（IAM Identity Center のユーザーなど）
- AWS CLI v2、Node.js 24

## 手順

### 1. 手元から AWS に入る

```bash
aws login          # ブラウザが開くので、管理者のユーザーでサインインする
aws sts get-caller-identity   # アカウント ID が出れば OK
```

リージョンを聞かれたら `ap-northeast-1`（東京）にする。

### 2. CDK の準備（アカウントごとに 1 回）

```bash
cd infra
npm ci
npx cdk bootstrap aws://<アカウントID>/ap-northeast-1
```

CDK がデプロイに使うロールとバケット（`CDKToolkit` スタック）ができる。

GitHub Actions 用の OIDC プロバイダ（AWS が GitHub を信用するための登録）は、1 つのアカウントに 1 つしか作れないので、CDK では作らず、アカウントにあるものを使う。今のアカウントには SNSアプリが作ったものがある。ないアカウントでは、先に作っておく。

```bash
aws iam list-open-id-connect-providers   # token.actions.githubusercontent.com があれば作らなくてよい
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com
```

SNSアプリの環境（Terraform の `persistent`）を片付けるときは、このプロバイダだけは消さずに残す。消すと、このアプリも GitHub から AWS に入れなくなる。

### 3. 常に残すスタックを作る

```bash
npx cdk deploy WorkoutLogBase \
  -c alertEmail=<通知を受け取るアドレス> \
  -c senderEmail=<確認メールの送信元アドレス> \
  -c recipientEmails=<確認メールを送る相手のアドレス>,<…>
```

- `alertEmail`：予算アラート（月 $10 の 50% を超えた・月末に超えそう）と、監視のアラームの通知先
- `senderEmail`：確認メールの From。SES で確認する
- `recipientEmails`：SES がサンドボックスのあいだは、確認したアドレスにしか送れない。動作確認や発表で登録に使うアドレスを並べる（カンマ区切り）

あとで送信先を足すときも、**3 つとも同じように渡して**流し直す（渡さなかったアドレスの確認は消える）。

出力の `DeployRoleArn` を控えておく。

### 4. 確認のメールを開く

次のメールが届くので、それぞれのリンクを押す。

- AWS Notifications の「Subscription Confirmation」（`alertEmail` 宛て）
- Amazon Web Services の「Email Address Verification Request」（`senderEmail` と `recipientEmails` の各アドレス宛て）

### 5. GitHub に変数とシークレットを設定する

デプロイ用ロールは、GitHub が送る `sub`（どのリポジトリ・ブランチからか）が一致したときだけ使える。このリポジトリの `sub` は ID 入りの形式で、`infra/lib/config.ts` の `githubSubject` に書いてある。リポジトリを移したときなどは、次のコマンドの `sub_claim_prefix` に `:ref:refs/heads/main` を付けた値に直し、手順 3 をやり直す。

```bash
gh api repos/626kouga-code/workout-log/actions/oidc/customization/sub
```

リポジトリの Settings → Secrets and variables → Actions に次の 2 つを足す。アクセスキーは使わない。

| 種類 | 名前 | 値 |
| --- | --- | --- |
| Variables | `AWS_DEPLOY_ROLE_ARN` | 手順 3 の出力の `DeployRoleArn` |
| Secrets | `SES_SENDER_EMAIL` | `senderEmail` と同じアドレス。公開リポジトリの Actions のログは誰でも見られるので、シークレットにしてログで伏せる |

`gh` で設定するなら：

```bash
gh variable set AWS_DEPLOY_ROLE_ARN --body "<DeployRoleArn>"
gh secret set SES_SENDER_EMAIL      # 聞かれたらアドレスを入れる
```

## 環境を作る・消す

GitHub の Actions → `aws-up` → Run workflow。終わると Summary に公開 URL が出る（20〜30 分）。

使い終わったら Actions → `aws-down` → Run workflow。DB は最終スナップショットを取ってから消える。次の `aws-up` で「前回のスナップショットから復元する」を選ぶと、データが戻る。

## 困ったとき

- **`aws-up` が途中で失敗した**：CloudFormation のコンソールで `WorkoutLogEnv` のイベントを見て原因を調べる。スタックが `ROLLBACK_COMPLETE` のままだと作り直せないので、`aws-down` を流してから `aws-up` をやり直す。`aws-down` が終わる（スタックが消える）前に `aws-up` を流さない
- **サービスの作成で失敗し、理由が分からない**：アプリが起動できないと、Express Mode は 15 分ほど起動を試してから `No rollback candidate was found` で失敗する。ロールバックでロググループも消えるので、ログが読めない。手元から失敗しても消さない設定で作ると、ログと ECS の停止理由が残る。調べ終わったら `cdk destroy` で消す

  ```bash
  cd infra
  export AWS_REGION=ap-northeast-1
  npx cdk deploy WorkoutLogEnv --exclusively --no-rollback --require-approval never \
    -c imageTag=<ECR にあるタグ（コミットの SHA）> -c senderEmail=<送信元のアドレス>
  npx cdk destroy WorkoutLogEnv --exclusively --force
  ```
- **アプリが起動しない**：CloudWatch Logs のロググループ `/workout-log/app` を見る。起動時のマイグレーションの失敗は `[start]` で始まる行に出る。`P1001: Can't reach database server` は、DB まで届かないときのほか、DB につなぐための証明書（`/app/certs`）が読めないときにも出る
- **確認メールが届かない**：SES のコンソールで、送信元と送信先のアドレスが「Verified」になっているかを見る
- **Windows の Git Bash から `aws` を使う**：`/workout-log/app` のような `/` で始まる引数が Windows のパスに書き換えられるので、`export MSYS_NO_PATHCONV=1` を付ける。ログに絵文字があると表示で止まるので、`export PYTHONUTF8=1` も付ける
- **費用を確かめたい**：Billing の Cost Explorer。予算アラートのメールが来たら、環境の消し忘れがないか確かめる
