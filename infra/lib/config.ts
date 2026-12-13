/** 2 つのスタックで共有する名前。スタックの間で値を受け渡さず、決まった名前で参照する */
export const NAMES = {
  /**
   * OIDC で AWS に入れるのは、このリポジトリの main ブランチだけ。
   * GitHub が送る sub は、ユーザーとリポジトリの ID が入る形式（use_immutable_subject）。
   * ID 入りなので、同じ名前でリポジトリを作り直されても入れない。
   * 調べ方：gh api repos/626kouga-code/workout-log/actions/oidc/customization/sub の sub_claim_prefix
   */
  githubSubject:
    "repo:626kouga-code@318127215/workout-log@1467692408:ref:refs/heads/main",
  repository: "workout-log",
  alertTopic: "workout-log-alerts",
  dbInstance: "workout-log-db",
  dbName: "workout_log",
  dbUser: "workout",
  cluster: "workout-log",
  service: "workout-log",
  logGroup: "/workout-log/app",
  bucket: (account: string, region: string) =>
    `workout-log-images-${account}-${region}`,
} as const;
