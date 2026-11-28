import Link from "next/link";
import {
  buildMonthGrid,
  monthLabel,
  shiftMonth,
  WEEKDAY_LABELS,
} from "@/lib/calendar";

type Props = {
  /** 表示する月 "YYYY-MM" */
  month: string;
  /** ワークアウトをした日 "YYYY-MM-DD" */
  workoutDays: string[];
  /** 日本時間の今日 "YYYY-MM-DD" */
  today: string;
};

const navClass =
  "flex size-11 items-center justify-center rounded-lg text-lg text-neutral-600 hover:bg-neutral-100";

/** 記録トップ（S-10）の月表示カレンダー。ワークアウトをした日に印を付ける（F-15） */
export function WorkoutCalendar({ month, workoutDays, today }: Props) {
  const marked = new Set(workoutDays);
  const weeks = buildMonthGrid(month);

  return (
    <section
      aria-label="カレンダー"
      className="w-full rounded-xl border border-neutral-200 bg-white p-3"
    >
      <div className="flex items-center justify-between">
        <Link
          href={`/workouts?month=${shiftMonth(month, -1)}`}
          scroll={false}
          aria-label="前の月"
          className={navClass}
        >
          ‹
        </Link>
        <h2 className="font-bold">{monthLabel(month)}</h2>
        <Link
          href={`/workouts?month=${shiftMonth(month, 1)}`}
          scroll={false}
          aria-label="次の月"
          className={navClass}
        >
          ›
        </Link>
      </div>
      <table className="mt-2 w-full table-fixed text-center text-sm">
        <caption className="sr-only">
          {monthLabel(month)}のワークアウト（{workoutDays.length} 日）
        </caption>
        <thead>
          <tr>
            {WEEKDAY_LABELS.map((label, i) => (
              <th
                key={label}
                scope="col"
                className={`py-1 text-xs font-normal ${
                  i === 5
                    ? "text-blue-600"
                    : i === 6
                      ? "text-red-600"
                      : "text-neutral-500"
                }`}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0].date}>
              {week.map((day) => {
                const hasWorkout = day.inMonth && marked.has(day.date);
                const isToday = day.date === today;
                return (
                  <td key={day.date} className="py-0.5">
                    <span
                      className={`mx-auto flex size-9 flex-col items-center justify-center rounded-full tabular-nums ${
                        !day.inMonth
                          ? "text-neutral-300"
                          : hasWorkout
                            ? "bg-blue-600 font-bold text-white"
                            : "text-neutral-800"
                      } ${isToday ? "ring-2 ring-blue-300" : ""}`}
                    >
                      <time dateTime={day.date}>{day.day}</time>
                      {hasWorkout && <span className="sr-only">記録あり</span>}
                      {isToday && <span className="sr-only">今日</span>}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
