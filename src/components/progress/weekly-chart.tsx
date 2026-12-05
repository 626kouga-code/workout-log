"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toShortDate } from "@/lib/date";
import type { WeekStat } from "@/lib/weekly-summary";

type Metric = "trainingDays" | "volumeKg";

const METRICS: Record<
  Metric,
  { title: string; unit: string; color: string; allowDecimals: boolean }
> = {
  trainingDays: {
    title: "トレーニング日数",
    unit: "日",
    color: "#2563eb",
    allowDecimals: false,
  },
  volumeKg: {
    title: "総ボリューム",
    unit: "kg",
    color: "#16a34a",
    allowDecimals: false,
  },
};

/** 週間サマリー（F-34）の棒グラフ。週のラベルは月曜日の日付 */
export function WeeklyChart({
  weeks,
  metric,
}: {
  weeks: WeekStat[];
  metric: Metric;
}) {
  const { title, unit, color, allowDecimals } = METRICS[metric];
  const data = weeks.map((week) => ({
    label: toShortDate(week.weekStart),
    value: week[metric],
  }));
  const format = (value: number) => `${value.toLocaleString("ja-JP")}${unit}`;

  return (
    <figure className="w-full">
      <figcaption className="mb-1 text-sm font-bold">{title}</figcaption>
      <div className="h-44 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          {/* 数値は下の表で読み上げるので、グラフのキーボード操作（role="application"）は付けない */}
          <BarChart
            accessibilityLayer={false}
            data={data}
            margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
          >
            <CartesianGrid vertical={false} stroke="#e5e5e5" />
            <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} />
            <YAxis
              allowDecimals={allowDecimals}
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={metric === "volumeKg" ? 48 : 24}
            />
            <Tooltip
              formatter={(value) => [format(Number(value)), title]}
              labelFormatter={(label) => `${label} の週`}
            />
            <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* グラフの数値は読み上げで分からないので、同じ内容を表でも持つ */}
      <table className="sr-only">
        <caption>週ごとの{title}</caption>
        <thead>
          <tr>
            <th scope="col">週（月曜日）</th>
            <th scope="col">{title}</th>
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              <td>{format(row.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
