import { toDisplayDate } from "@/lib/date";
import type { BodyWeightStatus } from "@/server/body-weights/body-weight-service";

const kg = (value: number) => `${value.toFixed(1)}kg`;

/** 目標との差の文（F-42）。プラスなら目標より重い */
export function targetDiffText(diffKg: number): string {
  if (diffKg === 0) return "目標を達成しています";
  return diffKg > 0
    ? `目標まであと ${kg(diffKg)}`
    : `目標より ${kg(-diffKg)} 少ない`;
}

/** 最新の体重と、目標との差（進捗トップ S-20 と体重 S-22 で共通） */
export function BodyWeightStatusView({ status }: { status: BodyWeightStatus }) {
  const { latest, targetWeightKg, diffKg } = status;
  if (!latest) {
    return (
      <p className="text-sm text-neutral-500">まだ体重の記録がありません。</p>
    );
  }
  return (
    <section aria-label="最新の体重">
      <dl className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <div className="flex items-baseline gap-1">
          <dt className="sr-only">最新の体重</dt>
          <dd className="text-2xl font-bold">{kg(latest.weightKg)}</dd>
          <dd className="text-xs text-neutral-500">
            （{toDisplayDate(latest.measuredOn)}）
          </dd>
        </div>
        {targetWeightKg !== null && (
          <div className="flex items-baseline gap-1 text-sm">
            <dt className="text-neutral-500">目標 {kg(targetWeightKg)}</dt>
            {diffKg !== null && (
              <dd className="font-bold">{targetDiffText(diffKg)}</dd>
            )}
          </div>
        )}
      </dl>
    </section>
  );
}
