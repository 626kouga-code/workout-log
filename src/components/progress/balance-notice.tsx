import Link from "next/link";
import { BODY_PART_LABELS, type BodyPart } from "@/lib/exercise";
import { RECENT_DAYS } from "@/lib/suggestions";

/**
 * 記録の偏りのお知らせ（F-35）。直近 7 日間にやっていない主要部位を知らせる。
 * なければ何も出さない。あくまで目安であることも書く。
 */
export function BalanceNotice({ untrained }: { untrained: BodyPart[] }) {
  if (untrained.length === 0) return null;
  const parts = untrained.map((part) => BODY_PART_LABELS[part]).join("・");
  return (
    <section
      aria-label="記録の偏り"
      className="w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm"
    >
      <p>
        直近{RECENT_DAYS}日間、<strong>{parts}</strong>
        のトレーニングをしていません。
      </p>
      <p className="mt-1 text-xs text-neutral-600">
        記録にもとづく目安です。
        <Link href="/workouts" className="text-blue-600 underline">
          記録トップでおすすめのメニューを見る
        </Link>
      </p>
    </section>
  );
}
