import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import {
  deleteBodyWeight,
  getBodyWeightSeries,
  getBodyWeightStatus,
  updateTargetWeight,
  upsertBodyWeight,
} from "./body-weight-service";

// 日本時間の 2026-12-05。3 か月の期間は 2026-09-05 から
const NOW = new Date("2026-12-05T03:00:00.000Z");

async function createUser(handle: string): Promise<string> {
  const id = newId();
  await db.user.create({
    data: {
      id,
      email: `${handle}@example.com`,
      passwordHash: "x",
      handle,
      displayName: handle,
    },
  });
  return id;
}

const record = (
  userId: string,
  measuredOn: string,
  weightKg: number,
  bodyFatPct: number | null = null,
) => upsertBodyWeight(userId, { measuredOn, weightKg, bodyFatPct });

describe("upsertBodyWeight（F-40）", () => {
  it("同じ日に記録すると上書きする（1 日 1 件）", async () => {
    const userId = await createUser("alice");
    const first = await record(userId, "2026-12-05", 60.5, 15.2);
    const second = await record(userId, "2026-12-05", 60.1);

    expect(second.id).toBe(first.id);
    expect(second).toMatchObject({ weightKg: 60.1, bodyFatPct: null });
    expect(await db.bodyWeight.count({ where: { userId } })).toBe(1);
  });

  it("別のユーザーの同じ日の記録は別々に持つ", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    await record(alice, "2026-12-05", 60);
    await record(bob, "2026-12-05", 80);
    expect(await db.bodyWeight.count()).toBe(2);
  });
});

describe("deleteBodyWeight（F-40）", () => {
  it("本人の記録を削除できる", async () => {
    const userId = await createUser("alice");
    const { id } = await record(userId, "2026-12-05", 60);
    await deleteBodyWeight(userId, id);
    expect(await db.bodyWeight.count()).toBe(0);
  });

  it("他人の記録は削除できず、存在しない記録と同じ NOT_FOUND になる", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    const { id } = await record(bob, "2026-12-05", 80);

    for (const target of [id, newId()]) {
      const error = await deleteBodyWeight(alice, target).catch((e) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("NOT_FOUND");
    }
    expect(await db.bodyWeight.count()).toBe(1);
  });
});

describe("getBodyWeightSeries（F-41, F-42）", () => {
  it("期間内の記録を返し、移動平均には期間の開始前 6 日の記録も使う", async () => {
    const userId = await createUser("alice");
    await record(userId, "2026-08-29", 70); // 開始の 7 日前（9/5 の 7 日間に入らないので、平均にも使わない）
    await record(userId, "2026-08-30", 62); // 開始のちょうど 6 日前（平均には使う）
    await record(userId, "2026-09-05", 60, 15.5); // 期間の最初の日
    await record(userId, "2026-12-01", 58);

    const series = await getBodyWeightSeries(userId, "3m", NOW);
    expect(series.points).toEqual([
      {
        date: "2026-09-05",
        weightKg: 60,
        bodyFatPct: 15.5,
        movingAverageKg: 61,
      },
      {
        date: "2026-12-01",
        weightKg: 58,
        bodyFatPct: null,
        movingAverageKg: 58,
      },
    ]);
    expect(series.records.map((r) => r.measuredOn)).toEqual([
      "2026-12-01",
      "2026-09-05",
    ]);

    const all = await getBodyWeightSeries(userId, "all", NOW);
    expect(all.points).toHaveLength(4);
  });

  it("他人の記録は混ざらない", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    await record(alice, "2026-12-01", 60);
    await record(bob, "2026-12-02", 80);
    const series = await getBodyWeightSeries(alice, "all", NOW);
    expect(series.points.map((p) => p.weightKg)).toEqual([60]);
    expect(series.latest).toEqual({ measuredOn: "2026-12-01", weightKg: 60 });
  });

  it("最新の体重は期間に関係なく返し、目標との差を出す", async () => {
    const userId = await createUser("alice");
    await record(userId, "2025-01-01", 65.3);
    await updateTargetWeight(userId, 60);

    const series = await getBodyWeightSeries(userId, "1m", NOW);
    expect(series.points).toEqual([]);
    expect(series).toMatchObject({
      latest: { measuredOn: "2025-01-01", weightKg: 65.3 },
      targetWeightKg: 60,
      diffKg: 5.3,
    });
  });
});

describe("updateTargetWeight・getBodyWeightStatus（F-42）", () => {
  it("目標を設定・解除でき、他人の目標は変えない", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    await updateTargetWeight(bob, 70);

    await updateTargetWeight(alice, 58.5);
    expect(await getBodyWeightStatus(alice)).toEqual({
      latest: null,
      targetWeightKg: 58.5,
      diffKg: null,
    });
    await updateTargetWeight(alice, null);
    expect((await getBodyWeightStatus(alice)).targetWeightKg).toBeNull();
    expect((await getBodyWeightStatus(bob)).targetWeightKg).toBe(70);
  });
});
