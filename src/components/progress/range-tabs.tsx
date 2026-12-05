import Link from "next/link";
import {
  PROGRESS_RANGE_LABELS,
  PROGRESS_RANGES,
  type ProgressRange,
} from "@/lib/progress-range";

/**
 * 期間の切り替え（1 か月・3 か月・1 年・すべて）。URL の ?range= に持つ。
 * 種目別グラフ（S-21）と体重（S-22）で共通に使う。
 */
export function RangeTabs({
  basePath,
  current,
}: {
  /** 例：/progress/body */
  basePath: string;
  current: ProgressRange;
}) {
  return (
    <nav aria-label="期間">
      <ul className="flex gap-1 rounded-lg bg-neutral-100 p-1 text-sm">
        {PROGRESS_RANGES.map((range) => {
          const selected = range === current;
          return (
            <li key={range} className="flex-1">
              <Link
                href={`${basePath}?range=${range}`}
                aria-current={selected ? "page" : undefined}
                replace
                scroll={false}
                className={`flex min-h-9 items-center justify-center rounded-md px-3 ${
                  selected ? "bg-white font-bold shadow-sm" : "text-neutral-600"
                }`}
              >
                {PROGRESS_RANGE_LABELS[range]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
