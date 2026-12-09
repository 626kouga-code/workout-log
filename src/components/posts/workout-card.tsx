import { toDisplayDate } from "@/lib/date";
import { PERSONAL_RECORD_LABELS } from "@/lib/personal-records";
import type { PersonalRecordType } from "@/lib/personal-records";
import type { WorkoutCardSummary } from "@/lib/workout-card";

/** 簡易版（タイムライン）と、自己ベストつきの詳細版（投稿詳細）のどちらも受け取る */
type WorkoutCardData = WorkoutCardSummary & {
  personalRecords?: { exerciseName: string; types: PersonalRecordType[] }[];
};

/**
 * 投稿に添付したワークアウトのカード（F-52）：種目ごとのまとめ、総ボリューム、時間、更新した自己ベスト。
 * タイムラインでは自己ベストを出さない（判定が重いため。投稿詳細でだけ出す）
 */
export function WorkoutCard({ workout }: { workout: WorkoutCardData }) {
  return (
    <section
      aria-label="添付したワークアウト"
      className="w-full rounded-xl border border-neutral-200 bg-white px-4 py-3"
    >
      <p className="text-xs text-neutral-500">
        {toDisplayDate(workout.performedOn)} のワークアウト
      </p>
      <dl className="mt-1 flex gap-4 text-sm">
        <div className="flex gap-1">
          <dt className="text-neutral-500">時間</dt>
          <dd className="font-bold">{workout.durationMinutes} 分</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-neutral-500">総ボリューム</dt>
          <dd className="font-bold">
            {workout.volumeKg.toLocaleString("ja-JP")} kg
          </dd>
        </div>
      </dl>
      {workout.exercises.length > 0 && (
        <ul aria-label="種目" className="mt-2 flex flex-col gap-1 text-sm">
          {workout.exercises.map((exercise, i) => (
            <li key={i}>
              <span className="font-bold">{exercise.name}</span>{" "}
              <span className="text-neutral-700">{exercise.summary}</span>
            </li>
          ))}
        </ul>
      )}
      {workout.personalRecords && workout.personalRecords.length > 0 && (
        <ul
          aria-label="更新した自己ベスト"
          className="mt-2 flex flex-wrap gap-1"
        >
          {workout.personalRecords.map((record, i) => (
            <li
              key={i}
              className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900"
            >
              PR {record.exerciseName}（
              {record.types.map((t) => PERSONAL_RECORD_LABELS[t]).join("・")}）
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
