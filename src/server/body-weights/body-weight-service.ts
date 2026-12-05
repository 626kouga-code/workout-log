import "server-only";
import {
  MOVING_AVERAGE_DAYS,
  movingAverages,
  targetDiffKg,
} from "@/lib/body-weight";
import { jstToday } from "@/lib/date";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { progressRangeStart, type ProgressRange } from "@/lib/progress-range";
import type { BodyWeightData } from "@/lib/validation/body-weight";
import { db } from "@/server/db";

/**
 * 体重の記録・推移・目標（F-40〜F-42）。
 * 本人の記録だけを扱う。他人のもの・存在しないものは区別せずに NOT_FOUND にする（存在を知らせない）。
 */

const BODY_WEIGHT_NOT_FOUND = "体重の記録が見つかりませんでした";

/** 体重の記録 1 件（一覧に使う） */
export type BodyWeightRecord = {
  id: string;
  /** 測定日（日本時間の日付 "YYYY-MM-DD"） */
  measuredOn: string;
  weightKg: number;
  bodyFatPct: number | null;
};

/** グラフの 1 点 */
export type BodyWeightPoint = {
  date: string;
  weightKg: number;
  bodyFatPct: number | null;
  /** 7 日間の移動平均 */
  movingAverageKg: number;
};

/** 最新の体重と目標（進捗トップと体重の画面の上に出す） */
export type BodyWeightStatus = {
  latest: { measuredOn: string; weightKg: number } | null;
  targetWeightKg: number | null;
  /** 最新の体重 − 目標体重（どちらかがなければ null） */
  diffKg: number | null;
};

export type BodyWeightSeries = BodyWeightStatus & {
  /** 期間内の記録（古い順。グラフ用） */
  points: BodyWeightPoint[];
  /** 期間内の記録（新しい順。一覧用） */
  records: BodyWeightRecord[];
};

const toDate = (value: Date) => value.toISOString().slice(0, 10);
const toDateOnly = (date: string) => new Date(`${date}T00:00:00.000Z`);
const toNumber = (value: { toString(): string } | null) =>
  value === null ? null : Number(value);

function toRecord(row: {
  id: string;
  measuredOn: Date;
  weightKg: { toString(): string };
  bodyFatPct: { toString(): string } | null;
}): BodyWeightRecord {
  return {
    id: row.id,
    measuredOn: toDate(row.measuredOn),
    weightKg: Number(row.weightKg),
    bodyFatPct: toNumber(row.bodyFatPct),
  };
}

/** 体重を記録する。同じ日の記録があれば上書きする（F-40） */
export async function upsertBodyWeight(
  userId: string,
  input: BodyWeightData,
): Promise<BodyWeightRecord> {
  const measuredOn = toDateOnly(input.measuredOn);
  const data = { weightKg: input.weightKg, bodyFatPct: input.bodyFatPct };
  const row = await db.bodyWeight.upsert({
    where: { userId_measuredOn: { userId, measuredOn } },
    create: { id: newId(), userId, measuredOn, ...data },
    update: data,
  });
  return toRecord(row);
}

/** 本人の体重の記録を削除する。他人のもの・存在しないものは NOT_FOUND */
export async function deleteBodyWeight(
  userId: string,
  bodyWeightId: string,
): Promise<void> {
  const { count } = await db.bodyWeight.deleteMany({
    where: { id: bodyWeightId, userId },
  });
  if (count === 0) throw new AppError("NOT_FOUND", BODY_WEIGHT_NOT_FOUND);
}

/** 目標体重を設定する。null なら解除する（F-42） */
export async function updateTargetWeight(
  userId: string,
  targetWeightKg: number | null,
): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { targetWeightKg } });
}

/** 最新の体重（期間に関係なく）と目標体重、その差 */
export async function getBodyWeightStatus(
  userId: string,
): Promise<BodyWeightStatus> {
  const [latest, user] = await Promise.all([
    db.bodyWeight.findFirst({
      where: { userId },
      orderBy: { measuredOn: "desc" },
      select: { measuredOn: true, weightKg: true },
    }),
    db.user.findUnique({
      where: { id: userId },
      select: { targetWeightKg: true },
    }),
  ]);
  const latestKg = latest ? Number(latest.weightKg) : null;
  const targetWeightKg = toNumber(user?.targetWeightKg ?? null);
  return {
    latest: latest
      ? {
          measuredOn: toDate(latest.measuredOn),
          weightKg: Number(latest.weightKg),
        }
      : null,
    targetWeightKg,
    diffKg: targetDiffKg(latestKg, targetWeightKg),
  };
}

/**
 * 期間内の体重・体脂肪率と 7 日間の移動平均（F-41）、最新の体重と目標との差（F-42）。
 * 期間の最初の日の移動平均にも前の記録が要るので、期間の開始の 6 日前から取る。
 */
export async function getBodyWeightSeries(
  userId: string,
  range: ProgressRange,
  now: Date = new Date(),
): Promise<BodyWeightSeries> {
  const start = progressRangeStart(jstToday(now), range);
  const fetchFrom = start
    ? new Date(
        toDateOnly(start).getTime() - (MOVING_AVERAGE_DAYS - 1) * 86_400_000,
      )
    : undefined;

  const [rows, status] = await Promise.all([
    db.bodyWeight.findMany({
      where: { userId, ...(fetchFrom && { measuredOn: { gte: fetchFrom } }) },
      orderBy: { measuredOn: "asc" },
      select: { id: true, measuredOn: true, weightKg: true, bodyFatPct: true },
    }),
    getBodyWeightStatus(userId),
  ]);

  const all = rows.map(toRecord);
  const averages = movingAverages(all);
  const inRange = all.filter((r) => start === null || r.measuredOn >= start);
  return {
    ...status,
    points: inRange.map((r) => ({
      date: r.measuredOn,
      weightKg: r.weightKg,
      bodyFatPct: r.bodyFatPct,
      movingAverageKg: averages.get(r.measuredOn)!,
    })),
    records: [...inRange].reverse(),
  };
}
