/** 2 つのスタックで共有する名前。スタックの間で値を受け渡さず、決まった名前で参照する */
export const NAMES = {
  /** GitHub のリポジトリ（OIDC で AWS に入れるのは、このリポジトリの main ブランチだけ） */
  githubRepo: "626kouga-code/workout-log",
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
