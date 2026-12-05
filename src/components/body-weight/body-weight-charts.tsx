"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toDisplayDate, toShortDate } from "@/lib/date";
import type { BodyWeightPoint } from "@/server/body-weights/body-weight-service";

const kg = (value: number) => `${value.toFixed(1)}kg`;
const pct = (value: number) => `${value.toFixed(1)}%`;

/**
 * 体重の推移（F-41, F-42）。グラフは 2 つに分ける（ユーザーの決定）：
 * 上：体重・7 日間の移動平均・目標線、下：体脂肪率。
 */
export function BodyWeightCharts({
  points,
  targetWeightKg,
}: {
  points: BodyWeightPoint[];
  targetWeightKg: number | null;
}) {
  if (points.length === 0) {
    return (
      <p className="text-sm text-neutral-500">この期間の記録はありません。</p>
    );
  }
  const fatPoints = points.filter((p) => p.bodyFatPct !== null);

  // 目標線が画面の外に出ないよう、目盛りの範囲に目標も含める
  const weights = points.flatMap((p) => [p.weightKg, p.movingAverageKg]);
  if (targetWeightKg !== null) weights.push(targetWeightKg);
  const domain: [number, number] = [
    Math.floor(Math.min(...weights) - 1),
    Math.ceil(Math.max(...weights) + 1),
  ];

  return (
    <div className="flex w-full flex-col gap-6">
      <figure className="w-full">
        <figcaption className="mb-1 text-sm font-bold">体重</figcaption>
        <div className="h-56 w-full" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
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
                domain={domain}
                tickFormatter={(v: number) => `${v}kg`}
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={48}
              />
              <Tooltip
                formatter={(value, name) => [kg(Number(value)), name]}
                labelFormatter={(label) => toDisplayDate(String(label))}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {targetWeightKg !== null && (
                <ReferenceLine
                  y={targetWeightKg}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  label={{
                    value: `目標 ${kg(targetWeightKg)}`,
                    position: "insideTopRight",
                    fontSize: 11,
                    fill: "#dc2626",
                  }}
                />
              )}
              <Line
                type="monotone"
                dataKey="weightKg"
                name="体重"
                stroke="#2563eb"
                strokeWidth={1.5}
                dot={{ r: 3 }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="movingAverageKg"
                name="7日間の移動平均"
                stroke="#ea580c"
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        {/* グラフの数値は読み上げで分からないので、同じ内容を表でも持つ */}
        <table className="sr-only">
          <caption>日ごとの体重</caption>
          <thead>
            <tr>
              <th scope="col">日付</th>
              <th scope="col">体重</th>
              <th scope="col">7日間の移動平均</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.date}>
                <th scope="row">{toDisplayDate(p.date)}</th>
                <td>{kg(p.weightKg)}</td>
                <td>{kg(p.movingAverageKg)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>

      <figure className="w-full">
        <figcaption className="mb-1 text-sm font-bold">体脂肪率</figcaption>
        {fatPoints.length === 0 ? (
          <p className="text-sm text-neutral-500">
            この期間の体脂肪率の記録はありません。
          </p>
        ) : (
          <>
            <div className="h-44 w-full" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  accessibilityLayer={false}
                  data={fatPoints}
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
                    domain={["dataMin - 1", "dataMax + 1"]}
                    tickFormatter={(v: number) => `${Math.round(v)}%`}
                    tick={{ fontSize: 11 }}
                    tickLine={false}
                    axisLine={false}
                    width={40}
                  />
                  <Tooltip
                    formatter={(value) => [pct(Number(value)), "体脂肪率"]}
                    labelFormatter={(label) => toDisplayDate(String(label))}
                  />
                  <Line
                    type="monotone"
                    dataKey="bodyFatPct"
                    name="体脂肪率"
                    stroke="#16a34a"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <table className="sr-only">
              <caption>日ごとの体脂肪率</caption>
              <thead>
                <tr>
                  <th scope="col">日付</th>
                  <th scope="col">体脂肪率</th>
                </tr>
              </thead>
              <tbody>
                {fatPoints.map((p) => (
                  <tr key={p.date}>
                    <th scope="row">{toDisplayDate(p.date)}</th>
                    <td>{pct(p.bodyFatPct!)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </figure>
    </div>
  );
}
