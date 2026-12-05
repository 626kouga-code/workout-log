import { jstWeekStart } from "@/lib/date";
import { BODY_PARTS, type BodyPart } from "@/lib/exercise";
import { completedSets, totalVolumeKg } from "@/lib/workout-stats";

/**
 * 週間サマリー（F-34）。直近 n 週（日本時間の月曜始まり）の、
 * 週ごとのトレーニング日数・総ボリュームと、部位別の割合（完了したセットの数で数える）。
 */

/** 既定の週数 */
export const SUMMARY_WEEKS = 8;

/** 集計に使うワークアウト（終了済みのものだけを渡す） */
export type SummaryWorkout = {
  /** 実施日（日本時間の日付 "YYYY-MM-DD"） */
  performedOn: string;
  sets: {
    bodyPart: BodyPart;
    weightKg: number | null;
    reps: number | null;
    completedAt: string | Date | null;
  }[];
};

export type WeekStat = {
  /** 週の月曜日 "YYYY-MM-DD" */
  weekStart: string;
  /** トレーニングした日数（同じ日の複数のワークアウトは 1 日） */
  trainingDays: number;
  /** 総ボリューム（kg） */
  volumeKg: number;
};

export type BodyPartShare = {
  bodyPart: BodyPart;
  setCount: number;
  /** 割合（0〜1） */
  ratio: number;
};

export type WeeklySummary = {
  /** 古い週から順に n 件（記録のない週も 0 で入れる） */
  weeks: WeekStat[];
  /** 完了したセットのある部位だけ（部位の表示順） */
  bodyParts: BodyPartShare[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** "YYYY-MM-DD" の日付に日数を足す（日付だけの計算なので UTC で行う） */
function addDays(date: string, days: number): string {
  const time = new Date(`${date}T00:00:00.000Z`).getTime() + days * DAY_MS;
  return new Date(time).toISOString().slice(0, 10);
}

/** 今日（日本時間）を含む週までの、直近 n 週の月曜日（古い順） */
export function recentWeekStarts(today: string, weeks: number): string[] {
  const thisWeek = jstWeekStart(today);
  return Array.from({ length: weeks }, (_, i) =>
    addDays(thisWeek, (i - (weeks - 1)) * 7),
  );
}

/** ワークアウトを週・部位ごとに集計する。範囲（weekStarts の最初の週〜最後の週）の外は数えない */
export function summarizeWeeks(
  workouts: SummaryWorkout[],
  weekStarts: string[],
): WeeklySummary {
  const days = new Map<string, Set<string>>();
  const volumes = new Map<string, number>();
  const setCounts = new Map<BodyPart, number>();
  const inRange = new Set(weekStarts);

  for (const workout of workouts) {
    const week = jstWeekStart(workout.performedOn);
    if (!inRange.has(week)) continue;

    const weekDays = days.get(week) ?? new Set<string>();
    weekDays.add(workout.performedOn);
    days.set(week, weekDays);
    volumes.set(week, (volumes.get(week) ?? 0) + totalVolumeKg(workout.sets));

    for (const set of completedSets(workout.sets)) {
      setCounts.set(set.bodyPart, (setCounts.get(set.bodyPart) ?? 0) + 1);
    }
  }

  const totalSets = [...setCounts.values()].reduce((a, b) => a + b, 0);
  return {
    weeks: weekStarts.map((weekStart) => ({
      weekStart,
      trainingDays: days.get(weekStart)?.size ?? 0,
      volumeKg: Math.round((volumes.get(weekStart) ?? 0) * 100) / 100,
    })),
    bodyParts: BODY_PARTS.filter((part) => setCounts.has(part)).map(
      (bodyPart) => {
        const setCount = setCounts.get(bodyPart)!;
        return { bodyPart, setCount, ratio: setCount / totalSets };
      },
    ),
  };
}
