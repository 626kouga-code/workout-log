import type { ExerciseKind } from "@/lib/exercise";
import {
  judgeSet,
  type PersonalBests,
  type PersonalRecordType,
} from "@/lib/personal-records";
import type { LocalSet, ServerPersonalRecord } from "./local-db";

/**
 * 記録中のセットに出す自己ベストの更新（F-33。PR バッジ）。
 * - サーバーの判定があり、そのあとセットを変えていなければ、サーバーの判定を使う（確定）
 * - なければ、端末に保存した自己ベストの現在値（前のワークアウトまでのもの）と比べる（圏外でも出る）
 * 未完了のセット・種別が分からないとき（種目を読み込む前）は出さない。
 */
export function personalRecordTypes(
  kind: ExerciseKind | undefined,
  bests: PersonalBests | undefined,
  set: LocalSet,
  server: ServerPersonalRecord | undefined,
): PersonalRecordType[] {
  if (set.completedAt === null || kind === undefined) return [];
  if (server && server.clientUpdatedAt === set.clientUpdatedAt) {
    return server.types;
  }
  return judgeSet(bests, kind, set);
}
