import { describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { PRESET_EXERCISES } from "@/server/exercises/presets";
import {
  getExerciseProgress,
  getPersonalRecords,
  getUntrainedBodyParts,
  getWeeklySummary,
  listRecordedExercises,
} from "./progress-service";

const preset = (name: string) =>
  PRESET_EXERCISES.find((e) => e.name === name)!.id;
const BENCH = preset("ベンチプレス");
const SQUAT = preset("スクワット");
const PULL_UP = preset("懸垂");
const PLANK = preset("プランク");
const RUNNING = preset("ランニング");

// 2026-12-02（水）日本時間の昼。直近 8 週は 2026-10-12（月）〜
const NOW = new Date("2026-12-02T03:00:00.000Z");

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

type SetInput = {
  weightKg?: number | null;
  reps?: number | null;
  durationSeconds?: number | null;
  distanceM?: number | null;
  completed?: boolean;
};

/** ワークアウトを作る。exercises は [種目ID, セット] の並び */
async function createWorkout(
  userId: string,
  performedOn: string,
  exercises: [string, SetInput[]][],
  { finished = true }: { finished?: boolean } = {},
): Promise<void> {
  const startedAt = new Date(`${performedOn}T01:00:00.000Z`);
  await db.workout.create({
    data: {
      id: newId(),
      userId,
      performedOn: new Date(`${performedOn}T00:00:00.000Z`),
      startedAt,
      finishedAt: finished ? new Date(startedAt.getTime() + 3_600_000) : null,
      clientUpdatedAt: startedAt,
      exercises: {
        create: exercises.map(([exerciseId, sets], i) => ({
          id: newId(),
          exerciseId,
          sortOrder: i,
          clientUpdatedAt: startedAt,
          sets: {
            create: sets.map((set, j) => ({
              id: newId(),
              sortOrder: j,
              weightKg: set.weightKg ?? null,
              reps: set.reps ?? null,
              durationSeconds: set.durationSeconds ?? null,
              distanceM: set.distanceM ?? null,
              completedAt: set.completed === false ? null : startedAt,
              clientUpdatedAt: startedAt,
            })),
          },
        })),
      },
    },
  });
}

describe("getPersonalRecords（F-32）", () => {
  it("種目ごとの自己ベストを、最初に達成した日つきで部位順に返す", async () => {
    const userId = await createUser("alice");
    await createWorkout(userId, "2026-11-01", [
      [SQUAT, [{ weightKg: 100, reps: 5 }]],
      [BENCH, [{ weightKg: 80, reps: 8 }]],
    ]);
    await createWorkout(userId, "2026-11-08", [
      [
        BENCH,
        [
          { weightKg: 80, reps: 10 },
          { weightKg: 85, reps: 3 },
        ],
      ],
    ]);
    await createWorkout(userId, "2026-11-15", [
      [BENCH, [{ weightKg: 85, reps: 3 }]], // 同じ値なので達成日は 11/8 のまま
    ]);

    const records = await getPersonalRecords(userId);
    expect(records.map((r) => r.name)).toEqual(["ベンチプレス", "スクワット"]);
    expect(records[0]).toMatchObject({
      exerciseId: BENCH,
      bodyPart: "CHEST",
      kind: "WEIGHT",
      bests: {
        maxWeight: { value: 85, achievedOn: "2026-11-08" },
        estimated1rm: { value: 106.67, achievedOn: "2026-11-08" },
        repsByWeight: {
          "80": { value: 10, achievedOn: "2026-11-08" },
          "85": { value: 3, achievedOn: "2026-11-08" },
        },
      },
    });
  });

  it("自重・時間の種目も数え、有酸素は含めない", async () => {
    const userId = await createUser("alice");
    await createWorkout(userId, "2026-11-01", [
      [PULL_UP, [{ reps: 12 }, { weightKg: 10, reps: 6 }]],
      [PLANK, [{ durationSeconds: 90 }]],
      [RUNNING, [{ durationSeconds: 1800, distanceM: 5000 }]],
    ]);

    const records = await getPersonalRecords(userId);
    expect(records.map((r) => r.name)).toEqual(["懸垂", "プランク"]);
    expect(records[0].bests.repsByWeight).toEqual({
      "0": { value: 12, achievedOn: "2026-11-01" },
      "10": { value: 6, achievedOn: "2026-11-01" },
    });
    expect(records[1].bests.durationByWeight).toEqual({
      "0": { value: 90, achievedOn: "2026-11-01" },
    });
  });

  it("記録中のワークアウト・未完了のセット・他のユーザーの記録は含めない", async () => {
    const userId = await createUser("alice");
    const otherId = await createUser("bob");
    await createWorkout(userId, "2026-11-01", [
      [
        BENCH,
        [
          { weightKg: 80, reps: 8 },
          { weightKg: 120, reps: 1, completed: false },
        ],
      ],
    ]);
    await createWorkout(
      userId,
      "2026-11-08",
      [[BENCH, [{ weightKg: 100, reps: 1 }]]],
      {
        finished: false,
      },
    );
    await createWorkout(otherId, "2026-11-01", [
      [BENCH, [{ weightKg: 140, reps: 1 }]],
    ]);

    const records = await getPersonalRecords(userId);
    expect(records).toHaveLength(1);
    expect(records[0].bests.maxWeight).toEqual({
      value: 80,
      achievedOn: "2026-11-01",
    });
  });
});

describe("getWeeklySummary（F-34）", () => {
  it("直近 8 週の週ごとの日数・総ボリュームと、部位別のセット数の割合を返す", async () => {
    const userId = await createUser("alice");
    await createWorkout(userId, "2026-10-11", [
      [BENCH, [{ weightKg: 80, reps: 10 }]],
    ]); // 8 週より前（日曜）
    await createWorkout(userId, "2026-10-12", [
      [BENCH, [{ weightKg: 80, reps: 10 }]],
    ]); // 最初の週の月曜
    await createWorkout(userId, "2026-11-30", [
      [
        BENCH,
        [
          { weightKg: 60, reps: 10 },
          { weightKg: 60, reps: 10, completed: false },
        ],
      ],
      [PULL_UP, [{ reps: 10 }]],
    ]);
    await createWorkout(userId, "2026-12-01", [
      [SQUAT, [{ weightKg: 100, reps: 5 }]],
    ]);
    await createWorkout(
      userId,
      "2026-12-02",
      [[SQUAT, [{ weightKg: 100, reps: 5 }]]],
      {
        finished: false, // 記録中は数えない
      },
    );

    const summary = await getWeeklySummary(userId, 8, NOW);
    expect(summary.weeks).toHaveLength(8);
    expect(summary.weeks[0]).toEqual({
      weekStart: "2026-10-12",
      trainingDays: 1,
      volumeKg: 800,
    });
    expect(summary.weeks[7]).toEqual({
      weekStart: "2026-11-30",
      trainingDays: 2,
      volumeKg: 1100,
    });
    expect(summary.weeks.slice(1, 7).every((w) => w.trainingDays === 0)).toBe(
      true,
    );
    expect(summary.bodyParts).toEqual([
      { bodyPart: "CHEST", setCount: 2, ratio: 0.5 },
      { bodyPart: "BACK", setCount: 1, ratio: 0.25 },
      { bodyPart: "LEGS", setCount: 1, ratio: 0.25 },
    ]);
  });

  it("記録がなければ 8 週ぶんの 0 と、空の部位を返す", async () => {
    const userId = await createUser("alice");
    const summary = await getWeeklySummary(userId, 8, NOW);
    expect(summary.weeks.map((w) => w.trainingDays)).toEqual(Array(8).fill(0));
    expect(summary.bodyParts).toEqual([]);
  });
});

describe("getExerciseProgress（F-30）", () => {
  it("期間内の、終了済みのワークアウトの完了したセットを日ごとにまとめる", async () => {
    const userId = await createUser("alice");
    const otherId = await createUser("bob");
    await createWorkout(userId, "2026-09-01", [
      [BENCH, [{ weightKg: 70, reps: 10 }]],
    ]); // 3 か月より前
    await createWorkout(userId, "2026-09-02", [
      [BENCH, [{ weightKg: 72.5, reps: 8 }]],
    ]); // 3 か月の最初の日
    await createWorkout(userId, "2026-11-30", [
      [
        BENCH,
        [
          { weightKg: 80, reps: 8 },
          { weightKg: 100, reps: 1, completed: false },
        ],
      ],
      [SQUAT, [{ weightKg: 100, reps: 5 }]],
    ]);
    await createWorkout(
      userId,
      "2026-12-02",
      [[BENCH, [{ weightKg: 90, reps: 1 }]]],
      {
        finished: false,
      },
    );
    await createWorkout(otherId, "2026-11-30", [
      [BENCH, [{ weightKg: 140, reps: 1 }]],
    ]);

    const progress = await getExerciseProgress(userId, BENCH, "3m", NOW);
    expect(progress?.exercise).toEqual({
      id: BENCH,
      name: "ベンチプレス",
      bodyPart: "CHEST",
      kind: "WEIGHT",
    });
    expect(progress?.points).toEqual([
      expect.objectContaining({
        date: "2026-09-02",
        maxWeightKg: 72.5,
        volumeKg: 580,
      }),
      expect.objectContaining({
        date: "2026-11-30",
        maxWeightKg: 80,
        volumeKg: 640,
      }),
    ]);

    const all = await getExerciseProgress(userId, BENCH, "all", NOW);
    expect(all?.points.map((p) => p.date)).toEqual([
      "2026-09-01",
      "2026-09-02",
      "2026-11-30",
    ]);
  });

  it("有酸素は距離と時間を返す", async () => {
    const userId = await createUser("alice");
    await createWorkout(userId, "2026-11-30", [
      [RUNNING, [{ durationSeconds: 1800, distanceM: 5000 }]],
    ]);
    const progress = await getExerciseProgress(userId, RUNNING, "1m", NOW);
    expect(progress?.points).toEqual([
      expect.objectContaining({ distanceM: 5000, totalDurationSeconds: 1800 }),
    ]);
  });

  it("他人が作った種目・存在しない種目なら null。記録のない種目は空の推移", async () => {
    const userId = await createUser("alice");
    const otherId = await createUser("bob");
    const othersExercise = newId();
    await db.exercise.create({
      data: {
        id: othersExercise,
        userId: otherId,
        name: "秘密の種目",
        bodyPart: "ARMS",
        kind: "WEIGHT",
      },
    });
    expect(
      await getExerciseProgress(userId, othersExercise, "all", NOW),
    ).toBeNull();
    expect(await getExerciseProgress(userId, newId(), "all", NOW)).toBeNull();
    expect(
      (await getExerciseProgress(userId, SQUAT, "all", NOW))?.points,
    ).toEqual([]);
  });
});

describe("listRecordedExercises・getPersonalRecords の種目の絞り込み", () => {
  it("記録のある種目を部位順に返し（有酸素も含む）、自己ベストは指定した種目だけにできる", async () => {
    const userId = await createUser("alice");
    await createWorkout(userId, "2026-11-30", [
      [RUNNING, [{ durationSeconds: 1800, distanceM: 5000 }]],
      [SQUAT, [{ weightKg: 100, reps: 5 }]],
      [BENCH, [{ weightKg: 80, reps: 8 }]],
      [PLANK, [{ durationSeconds: 60, completed: false }]],
    ]);
    await createWorkout(userId, "2026-12-01", [[PULL_UP, [{ reps: 10 }]]], {
      finished: false,
    });

    const recorded = await listRecordedExercises(userId);
    expect(recorded.map((e) => e.name)).toEqual([
      "ベンチプレス",
      "スクワット",
      "ランニング",
    ]);

    const squat = await getPersonalRecords(userId, SQUAT);
    expect(squat.map((r) => r.name)).toEqual(["スクワット"]);
  });
});

describe("getUntrainedBodyParts（F-35 記録の偏り）", () => {
  it("今日を含む過去 7 日間に、完了したセットがない主要部位を返す", async () => {
    const userId = await createUser("alice");
    // NOW は 2026-12-02（水）。過去 7 日間は 11/26〜12/2
    await createWorkout(userId, "2026-11-25", [
      [BENCH, [{ weightKg: 80, reps: 8 }]],
    ]); // 7 日前（数えない）
    await createWorkout(userId, "2026-11-26", [
      [SQUAT, [{ weightKg: 100, reps: 5 }]],
    ]); // 6 日前（数える）
    await createWorkout(userId, "2026-12-01", [
      [PULL_UP, [{ reps: 10, completed: false }]], // 未完了のセットは数えない
      [PLANK, [{ durationSeconds: 60 }]], // 腹は知らせない部位
    ]);
    await createWorkout(
      userId,
      "2026-12-02",
      [[preset("ショルダープレス"), [{ weightKg: 30, reps: 10 }]]],
      {
        finished: false, // 記録中は数えない
      },
    );

    expect(await getUntrainedBodyParts(userId, NOW)).toEqual([
      "CHEST",
      "BACK",
      "SHOULDERS",
      "ARMS",
    ]);
  });

  it("まだワークアウトを終えたことがなければ、知らせない（空）", async () => {
    const userId = await createUser("alice");
    await createWorkout(
      userId,
      "2026-12-02",
      [[BENCH, [{ weightKg: 80, reps: 8 }]]],
      {
        finished: false,
      },
    );
    expect(await getUntrainedBodyParts(userId, NOW)).toEqual([]);
  });

  it("他人の記録は数えない", async () => {
    const alice = await createUser("alice");
    const bob = await createUser("bob");
    await createWorkout(alice, "2026-10-01", [
      [BENCH, [{ weightKg: 80, reps: 8 }]],
    ]);
    await createWorkout(bob, "2026-12-01", [
      [BENCH, [{ weightKg: 80, reps: 8 }]],
    ]);
    expect(await getUntrainedBodyParts(alice, NOW)).toHaveLength(5);
  });
});

describe("集計の性能（非機能要件：3 年分で 1 秒以内）", () => {
  it(
    "500 ワークアウト・2 万セットで、自己ベスト一覧・週間サマリー・種目別グラフの画面がそれぞれ 1 秒以内に返る",
    { timeout: 120_000 },
    async () => {
      const userId = await createUser("heavy");
      const exerciseIds = [
        BENCH,
        SQUAT,
        PULL_UP,
        PLANK,
        preset("デッドリフト"),
      ];
      const workouts: Prisma.WorkoutCreateManyInput[] = [];
      const workoutExercises: Prisma.WorkoutExerciseCreateManyInput[] = [];
      const sets: Prisma.WorkoutSetCreateManyInput[] = [];
      // 約 2 日おきに 500 回（3 年弱）。1 回 5 種目 × 8 セット = 40 セット
      for (let w = 0; w < 500; w++) {
        const startedAt = new Date(NOW.getTime() - (500 - w) * 2 * 86_400_000);
        const workoutId = newId();
        workouts.push({
          id: workoutId,
          userId,
          performedOn: new Date(
            `${startedAt.toISOString().slice(0, 10)}T00:00:00.000Z`,
          ),
          startedAt,
          finishedAt: new Date(startedAt.getTime() + 3_600_000),
          clientUpdatedAt: startedAt,
        });
        exerciseIds.forEach((exerciseId, e) => {
          const workoutExerciseId = newId();
          workoutExercises.push({
            id: workoutExerciseId,
            workoutId,
            exerciseId,
            sortOrder: e,
            clientUpdatedAt: startedAt,
          });
          for (let s = 0; s < 8; s++) {
            sets.push({
              id: newId(),
              workoutExerciseId,
              sortOrder: s,
              weightKg: 40 + ((w + s) % 60),
              reps: 1 + ((w + e + s) % 12),
              durationSeconds: exerciseId === PLANK ? 30 + s * 10 : null,
              completedAt: startedAt,
              clientUpdatedAt: startedAt,
            });
          }
        });
      }
      await db.workout.createMany({ data: workouts });
      await db.workoutExercise.createMany({ data: workoutExercises });
      for (let i = 0; i < sets.length; i += 5000) {
        await db.workoutSet.createMany({ data: sets.slice(i, i + 5000) });
      }
      expect(sets).toHaveLength(20_000);

      let started = performance.now();
      const records = await getPersonalRecords(userId);
      const recordsMs = performance.now() - started;

      started = performance.now();
      const summary = await getWeeklySummary(userId, 8, NOW);
      const summaryMs = performance.now() - started;

      expect(records).toHaveLength(exerciseIds.length);
      expect(summary.weeks.some((w) => w.trainingDays > 0)).toBe(true);
      // 種目別グラフの画面（S-21）で使う集計をまとめて（期間は「すべて」）
      started = performance.now();
      const [progress, recorded, benchRecords] = await Promise.all([
        getExerciseProgress(userId, BENCH, "all", NOW),
        listRecordedExercises(userId),
        getPersonalRecords(userId, BENCH),
      ]);
      const graphMs = performance.now() - started;

      expect(progress?.points).toHaveLength(500);
      expect(recorded).toHaveLength(exerciseIds.length);
      expect(benchRecords).toHaveLength(1);
      expect(recordsMs).toBeLessThan(1000);
      expect(summaryMs).toBeLessThan(1000);
      expect(graphMs).toBeLessThan(1000);
    },
  );
});
