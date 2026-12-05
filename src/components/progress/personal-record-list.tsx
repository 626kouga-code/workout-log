import Link from "next/link";
import { toDisplayDate } from "@/lib/date";
import { BODY_PART_LABELS, type ExerciseKind } from "@/lib/exercise";
import { formatWeightKg } from "@/lib/format";
import type { DatedRecord } from "@/lib/personal-records";
import { formatTimer } from "@/lib/timer";
import type { ExercisePersonalRecords } from "@/server/progress/progress-service";

/** 自己ベスト一覧（F-32）。種目ごとに開閉し、開くと重量ごとの記録が見える */
export function PersonalRecordList({
  records,
}: {
  records: ExercisePersonalRecords[];
}) {
  if (records.length === 0) {
    return (
      <p className="text-sm text-neutral-500">
        まだ自己ベストはありません。ワークアウトを終了すると表示されます。
      </p>
    );
  }
  return (
    <ul aria-label="自己ベスト" className="flex flex-col gap-2">
      {records.map((record) => (
        <li key={record.exerciseId}>
          <PersonalRecordItem record={record} showGraphLink />
        </li>
      ))}
    </ul>
  );
}

/**
 * 1 種目の自己ベスト。進捗トップでは閉じて並べ、開くと重量ごとの記録と「グラフを見る」が出る。
 * 種目別グラフの画面（S-21）では開いた状態で使う。
 */
export function PersonalRecordItem({
  record,
  open = false,
  showGraphLink = false,
}: {
  record: ExercisePersonalRecords;
  open?: boolean;
  showGraphLink?: boolean;
}) {
  const { bests, kind } = record;
  const isTimed = kind === "TIMED";
  const byWeight = isTimed ? bests.durationByWeight : bests.repsByWeight;
  const rows = Object.entries(byWeight).sort(
    ([a], [b]) => Number(b) - Number(a),
  );

  return (
    <details
      open={open}
      className="rounded-xl border border-neutral-200 bg-white"
    >
      <summary className="flex cursor-pointer flex-col gap-1 px-4 py-3">
        <span className="flex items-baseline gap-2">
          <span className="font-bold">{record.name}</span>
          <span className="text-xs text-neutral-500">
            {BODY_PART_LABELS[record.bodyPart]}
          </span>
        </span>
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {kind === "WEIGHT" ? (
            <>
              <Headline
                label="最大重量"
                record={bests.maxWeight}
                format={formatWeightKg}
              />
              <Headline
                label="推定 1RM"
                record={bests.estimated1rm}
                format={formatWeightKg}
              />
            </>
          ) : (
            <Headline
              label={isTimed ? "最長時間" : "最大回数"}
              record={bestOf(Object.values(byWeight))}
              format={isTimed ? formatTimer : formatReps}
            />
          )}
        </span>
      </summary>
      {rows.length > 0 && (
        <table className="mx-4 mb-3 w-[calc(100%-2rem)] text-sm">
          <caption className="sr-only">
            {record.name}の
            {isTimed ? "重量ごとの最長時間" : "重量ごとの最大回数"}
          </caption>
          <thead>
            <tr className="border-b border-neutral-200 text-left text-xs text-neutral-500">
              <th scope="col" className="py-1 font-normal">
                重量
              </th>
              <th scope="col" className="py-1 font-normal">
                {isTimed ? "時間" : "回数"}
              </th>
              <th scope="col" className="py-1 font-normal">
                達成日
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([key, row]) => (
              <tr key={key} className="border-b border-neutral-100">
                <td className="py-1">{weightLabel(kind, key)}</td>
                <td className="py-1">
                  {isTimed ? formatTimer(row.value) : formatReps(row.value)}
                </td>
                <td className="py-1 text-neutral-500">
                  {toDisplayDate(row.achievedOn)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {showGraphLink && (
        <Link
          href={`/progress/exercises/${record.exerciseId}`}
          className="mx-4 mb-3 inline-block text-sm text-blue-600 underline"
        >
          {record.name}のグラフを見る
        </Link>
      )}
    </details>
  );
}

function Headline({
  label,
  record,
  format,
}: {
  label: string;
  record: DatedRecord | null;
  format: (value: number) => string;
}) {
  if (record === null) return null;
  return (
    <span>
      <span className="text-neutral-500">{label} </span>
      <span className="font-bold">{format(record.value)}</span>
      <span className="text-xs text-neutral-500">
        （{toDisplayDate(record.achievedOn)}）
      </span>
    </span>
  );
}

const formatReps = (reps: number) => `${reps}回`;

/** 重量ごとの記録のうち、いちばん大きいもの（同じ値なら先に達成したもの） */
function bestOf(records: DatedRecord[]): DatedRecord | null {
  return records.reduce<DatedRecord | null>(
    (best, record) =>
      best === null ||
      record.value > best.value ||
      (record.value === best.value && record.achievedOn < best.achievedOn)
        ? record
        : best,
    null,
  );
}

/** 重量ごとの記録の見出し。自重・時間の種目で加重なし（"0"）は「自重」「加重なし」 */
function weightLabel(kind: ExerciseKind, key: string): string {
  const weight = Number(key);
  if (kind === "WEIGHT") return formatWeightKg(weight);
  if (weight === 0) return kind === "BODYWEIGHT" ? "自重" : "加重なし";
  return `加重 ${formatWeightKg(weight)}`;
}
