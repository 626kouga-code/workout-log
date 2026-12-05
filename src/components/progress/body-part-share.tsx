import { BODY_PART_LABELS } from "@/lib/exercise";
import type { BodyPartShare as Share } from "@/lib/weekly-summary";

/** 部位別の割合（F-34）。完了したセットの数で数える */
export function BodyPartShare({ shares }: { shares: Share[] }) {
  if (shares.length === 0) {
    return <p className="text-sm text-neutral-500">まだ記録がありません。</p>;
  }
  return (
    <ul aria-label="部位別の割合" className="flex w-full flex-col gap-2">
      {shares.map(({ bodyPart, setCount, ratio }) => {
        const percent = Math.round(ratio * 100);
        const label = BODY_PART_LABELS[bodyPart];
        return (
          <li key={bodyPart} className="flex items-center gap-2 text-sm">
            <span className="w-12 shrink-0">{label}</span>
            <span
              className="h-3 flex-1 overflow-hidden rounded-full bg-neutral-100"
              aria-hidden="true"
            >
              <span
                className="block h-full rounded-full bg-blue-600"
                style={{ width: `${percent}%` }}
              />
            </span>
            <span className="w-24 shrink-0 text-right tabular-nums">
              {percent}%（{setCount}セット）
            </span>
          </li>
        );
      })}
    </ul>
  );
}
