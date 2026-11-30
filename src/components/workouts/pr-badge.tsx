import {
  PERSONAL_RECORD_LABELS,
  type PersonalRecordType,
} from "@/lib/personal-records";

/** 自己ベストを更新したセットに付ける「PR」バッジ（種類付き。F-33） */
export function PrBadge({ types }: { types: PersonalRecordType[] }) {
  if (types.length === 0) return null;
  const labels = types.map((type) => PERSONAL_RECORD_LABELS[type]).join("・");
  return (
    <span
      role="img"
      aria-label={`自己ベスト更新（${labels}）`}
      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800"
    >
      <span aria-hidden="true">PR</span>
      <span aria-hidden="true" className="font-normal">
        {labels}
      </span>
    </span>
  );
}
