"use client";

import { useRouter } from "next/navigation";
import { BODY_PART_LABELS, BODY_PARTS } from "@/lib/exercise";
import type { ProgressRange } from "@/lib/progress-range";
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
