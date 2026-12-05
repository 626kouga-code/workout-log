"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { BODY_PART_LABELS, BODY_PARTS } from "@/lib/exercise";
import {
  PROGRESS_RANGE_LABELS,
  PROGRESS_RANGES,
  type ProgressRange,
} from "@/lib/exercise-progress";
import type { ProgressExercise } from "@/server/progress/progress-service";

export const exerciseGraphPath = (exerciseId: string, range: ProgressRange) =>
  `/progress/exercises/${exerciseId}?range=${range}`;

/** 種目の切り替え（記録のある種目から選ぶ。部位ごとにまとめる） */
export function ExerciseSwitcher({
  exercises,
  currentId,
  range,
}: {
  exercises: ProgressExercise[];
  currentId: string;
  range: ProgressRange;
}) {
  const router = useRouter();
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-neutral-500">種目</span>
      <select
        value={currentId}
        onChange={(event) =>
          router.push(exerciseGraphPath(event.target.value, range))
        }
        className="min-h-11 rounded-lg border border-neutral-300 bg-white px-3"
      >
        {BODY_PARTS.map((part) => {
          const items = exercises.filter((e) => e.bodyPart === part);
          if (items.length === 0) return null;
          return (
            <optgroup key={part} label={BODY_PART_LABELS[part]}>
              {items.map((exercise) => (
                <option key={exercise.id} value={exercise.id}>
                  {exercise.name}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    </label>
  );
}

/** 期間の切り替え（1 か月・3 か月・1 年・すべて）。URL の ?range= に持つ */
export function RangeTabs({
  exerciseId,
  current,
}: {
  exerciseId: string;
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
                href={exerciseGraphPath(exerciseId, range)}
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
