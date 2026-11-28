/**
 * 月表示のカレンダー（記録トップ S-10、F-15）。
 * 日付は "YYYY-MM-DD"、月は "YYYY-MM" の文字列で扱う（実施日は日本時間の日付。docs/03）。
 * 暦の計算だけなので、時差の影響を受けないよう UTC の Date で計算する。
 */

export type CalendarDay = {
  /** "YYYY-MM-DD" */
  date: string;
  /** 日（1〜31） */
  day: number;
  /** 表示中の月の日か（前後の月の埋め草なら false） */
  inMonth: boolean;
};

/** 曜日の見出し（月曜始まり） */
export const WEEKDAY_LABELS = ["月", "火", "水", "木", "金", "土", "日"];

const pad = (n: number) => String(n).padStart(2, "0");

function toDateString(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function parseMonthParts(month: string): [number, number] {
  const [year, m] = month.split("-").map(Number);
  return [year, m - 1];
}

/** 日付 "YYYY-MM-DD" の月 "YYYY-MM" */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** 月を delta か月ずらす（"2026-12" に +1 → "2027-01"） */
export function shiftMonth(month: string, delta: number): string {
  const [year, m] = parseMonthParts(month);
  const d = new Date(Date.UTC(year, m + delta, 1));
  return toDateString(d).slice(0, 7);
}

/** 月の初日と末日 "YYYY-MM-DD" */
export function monthRange(month: string): { first: string; last: string } {
  const [year, m] = parseMonthParts(month);
  return {
    first: toDateString(new Date(Date.UTC(year, m, 1))),
    last: toDateString(new Date(Date.UTC(year, m + 1, 0))),
  };
}

/** 日付 "YYYY-MM-DD" の曜日（"月"〜"日"） */
export function weekdayOf(date: string): string {
  const [year, m, d] = date.split("-").map(Number);
  const day = new Date(Date.UTC(year, m - 1, d)).getUTCDay();
  return WEEKDAY_LABELS[(day + 6) % 7];
}

/** 月の表示名（"2026年11月"） */
export function monthLabel(month: string): string {
  const [year, m] = parseMonthParts(month);
  return `${year}年${m + 1}月`;
}

/**
 * 月のカレンダーを、月曜始まりの週ごとに並べる。
 * 1 日より前と末日より後は、前後の月の日で埋めて 7 日ずつにする。
 */
export function buildMonthGrid(month: string): CalendarDay[][] {
  const [year, m] = parseMonthParts(month);
  const first = new Date(Date.UTC(year, m, 1));
  // getUTCDay は日曜 0 〜 土曜 6。月曜を 0 にする
  const offset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
  const weekCount = Math.ceil((offset + daysInMonth) / 7);

  const weeks: CalendarDay[][] = [];
  for (let w = 0; w < weekCount; w++) {
    const week: CalendarDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.UTC(year, m, 1 - offset + w * 7 + i));
      week.push({
        date: toDateString(d),
        day: d.getUTCDate(),
        inMonth: d.getUTCMonth() === m,
      });
    }
    weeks.push(week);
  }
  return weeks;
}
