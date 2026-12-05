"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toDisplayDate, toShortDate } from "@/lib/date";
import type { ExerciseKind } from "@/lib/exercise";
import type { ProgressPoint } from "@/lib/exercise-progress";
import { formatWeightKg } from "@/lib/format";
import { formatTimer } from "@/lib/timer";

type MetricKey = Exclude<keyof ProgressPoint, "date">;

type ChartConfig = {
  title: string;
  lines: { key: MetricKey; name: string; color: string }[];
  format: (value: number) => string;
};

const BLUE = "#2563eb";
const ORANGE = "#ea580c";
const GREEN = "#16a34a";

const kg = (value: number) => formatWeightKg(value);
const reps = (value: number) => `${value}回`;
const km = (meters: number) => `${Number((meters / 1000).toFixed(2))}km`;
const minutes = (seconds: number) => `${Math.round(seconds / 60)}分`;

/**
 * 種別ごとのグラフ（ユーザーの決定：桁の違う値は 2 つのグラフに分ける）。
 * 重量：最大重量と推定 1RM／総ボリューム、自重：最大回数／合計回数、
 * 時間：最長時間／合計時間、有酸素：距離／時間
 */
const CHARTS: Record<ExerciseKind, [ChartConfig, ChartConfig]> = {
  WEIGHT: [
    {
      title: "最大重量・推定 1RM",
      lines: [
        { key: "maxWeightKg", name: "最大重量", color: BLUE },
        { key: "estimated1rm", name: "推定 1RM", color: ORANGE },
      ],
      format: kg,
    },
    {
      title: "総ボリューム",
      lines: [{ key: "volumeKg", name: "総ボリューム", color: GREEN }],
      format: kg,
    },
  ],
  BODYWEIGHT: [
    {
      title: "最大回数",
      lines: [{ key: "maxReps", name: "最大回数", color: BLUE }],
      format: reps,
    },
    {
      title: "合計回数",
      lines: [{ key: "totalReps", name: "合計回数", color: GREEN }],
      format: reps,
    },
  ],
  TIMED: [
    {
      title: "最長時間",
      lines: [{ key: "maxDurationSeconds", name: "最長時間", color: BLUE }],
      format: formatTimer,
    },
    {
      title: "合計時間",
      lines: [{ key: "totalDurationSeconds", name: "合計時間", color: GREEN }],
      format: formatTimer,
    },
  ],
  CARDIO: [
    {
      title: "距離",
      lines: [{ key: "distanceM", name: "距離", color: BLUE }],
      format: km,
    },
    {
      title: "時間",
      lines: [{ key: "totalDurationSeconds", name: "時間", color: GREEN }],
      format: minutes,
    },
  ],
};

/** 種目別グラフ（F-30）。日ごとの推移を折れ線グラフ 2 つで表示する */
export function ExerciseProgressCharts({
  kind,
  points,
}: {
  kind: ExerciseKind;
  points: ProgressPoint[];
}) {
  if (points.length === 0) {
    return (
      <p className="text-sm text-neutral-500">この期間の記録はありません。</p>
    );
  }
  return (
    <div className="flex w-full flex-col gap-6">
      {CHARTS[kind].map((config) => (
        <ProgressLineChart key={config.title} config={config} points={points} />
      ))}
    </div>
  );
}

function ProgressLineChart({
  config,
  points,
}: {
  config: ChartConfig;
  points: ProgressPoint[];
}) {
  const { title, lines, format } = config;
  return (
    <figure className="w-full">
      <figcaption className="mb-1 text-sm font-bold">{title}</figcaption>
      <div className="h-56 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          {/* 数値は下の表で読み上げるので、グラフのキーボード操作（role="application"）は付けない */}
          <LineChart
            accessibilityLayer={false}
            data={points}
            margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
          >
            <CartesianGrid vertical={false} stroke="#e5e5e5" />
            <XAxis
              dataKey="date"
              tickFormatter={toShortDate}
              tick={{ fontSize: 11 }}
              tickLine={false}
              minTickGap={16}
            />
            <YAxis
              domain={["auto", "auto"]}
              tickFormatter={format}
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              width={56}
            />
            <Tooltip
              formatter={(value, name) => [format(Number(value)), name]}
              labelFormatter={(label) => toDisplayDate(String(label))}
            />
            {lines.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
            {lines.map((line) => (
              <Line
                key={line.key}
                type="monotone"
                dataKey={line.key}
                name={line.name}
                stroke={line.color}
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* グラフの数値は読み上げで分からないので、同じ内容を表でも持つ */}
      <table className="sr-only">
        <caption>日ごとの{title}</caption>
        <thead>
          <tr>
            <th scope="col">日付</th>
            {lines.map((line) => (
              <th key={line.key} scope="col">
                {line.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.date}>
              <th scope="row">{toDisplayDate(point.date)}</th>
              {lines.map((line) => {
                const value = point[line.key];
                return (
                  <td key={line.key}>{value === null ? "—" : format(value)}</td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
