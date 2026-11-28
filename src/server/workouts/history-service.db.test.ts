import { beforeEach, describe, expect, it } from "vitest";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { PRESET_EXERCISES } from "@/server/exercises/presets";
import { listWorkoutDays, listWorkoutHistory } from "./history-service";

const BENCH = PRESET_EXERCISES.find((e) => e.name === "ベンチプレス")!.id;
const SQUAT = PRESET_EXERCISES.find((e) => e.name === "スクワット")!.id;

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

type WorkoutOptions = {
  performedOn?: string;
  finished?: boolean;
  exerciseIds?: string[];
};

/** 終了済みのワークアウトを作る（種目ごとに 80kg×8 の完了セットと未完了セットを 1 つずつ） */
async function createWorkout(
  userId: string,
  {
    performedOn = "2026-11-25",
    finished = true,
    exerciseIds = [BENCH],
  }: WorkoutOptions = {},
): Promise<string> {
  const id = newId();
  const startedAt = new Date(`${performedOn}T01:00:00.000Z`);
  await db.workout.create({
    data: {
      id,
      userId,
      performedOn: new Date(`${performedOn}T00:00:00.000Z`),
      startedAt,
      finishedAt: finished ? new Date(startedAt.getTime() + 45 * 60_000) : null,
      clientUpdatedAt: startedAt,
      exercises: {
        create: exerciseIds.map((exerciseId, i) => ({
          id: newId(),
          exerciseId,
          sortOrder: i,
          clientUpdatedAt: startedAt,
          sets: {
            create: [
              {
                id: newId(),
                sortOrder: 0,
                weightKg: 80,
                reps: 8,
                completedAt: startedAt,
                clientUpdatedAt: startedAt,
              },
              {
                id: newId(),
                sortOrder: 1,
                weightKg: 100,
                reps: 5,
                completedAt: null,
                clientUpdatedAt: startedAt,
              },
            ],
          },
        })),
      },
    },
  });
  return id;
}

let me: string;
let other: string;

beforeEach(async () => {
  me = await createUser("me");
  other = await createUser("other");
});

describe("listWorkoutHistory", () => {
  it("カーソルで続きを取ると、新しい順に重複・欠落なく全件たどれる", async () => {
    const created: string[] = [];
    for (let i = 0; i < 45; i++) created.push(await createWorkout(me));

    const pages = [];
    let cursor: string | null = null;
    do {
      const page = await listWorkoutHistory(me, { cursor, limit: 20 });
      pages.push(page);
      cursor = page.nextCursor;
    } while (cursor !== null);

    expect(pages.map((p) => p.items.length)).toEqual([20, 20, 5]);
    const ids = pages.flatMap((p) => p.items.map((item) => item.id));
    expect(ids).toEqual([...created].reverse());
    expect(new Set(ids).size).toBe(45);
  });

  it("件数がちょうど 1 ページ分なら、続きはない", async () => {
    for (let i = 0; i < 20; i++) await createWorkout(me);
    const page = await listWorkoutHistory(me, { cursor: null, limit: 20 });
    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).toBeNull();
  });

  it("他人のワークアウトと、記録中のワークアウトは出ない", async () => {
    const mine = await createWorkout(me);
    await createWorkout(me, { finished: false });
    await createWorkout(other);

    const page = await listWorkoutHistory(me, { cursor: null, limit: 20 });
    expect(page.items.map((item) => item.id)).toEqual([mine]);
  });

  it("1 件ごとに、実施日・所要時間・種目名・完了セット数・総ボリュームを返す", async () => {
    const id = await createWorkout(me, {
      performedOn: "2026-11-28",
      exerciseIds: [BENCH, SQUAT],
    });

    const [item] = (await listWorkoutHistory(me, { cursor: null, limit: 20 }))
      .items;
    expect(item).toEqual({
      id,
      performedOn: "2026-11-28",
      startedAt: "2026-11-28T01:00:00.000Z",
      durationMinutes: 45,
      exerciseNames: ["ベンチプレス", "スクワット"],
      // 未完了のセットは数えない
      completedSetCount: 2,
      volumeKg: 80 * 8 * 2,
    });
  });

  it("種目で絞り込むと、その種目を含むワークアウトだけになる", async () => {
    const benchOnly = await createWorkout(me, { exerciseIds: [BENCH] });
    const both = await createWorkout(me, { exerciseIds: [BENCH, SQUAT] });
    await createWorkout(me, { exerciseIds: [SQUAT] });

    const page = await listWorkoutHistory(
      me,
      { cursor: null, limit: 20 },
      { exerciseId: BENCH },
    );
    expect(page.items.map((item) => item.id)).toEqual([both, benchOnly]);
  });

  it("部位で絞り込むと、その部位の種目を含むワークアウトだけになる", async () => {
    await createWorkout(me, { exerciseIds: [BENCH] });
    const legs = await createWorkout(me, { exerciseIds: [SQUAT] });

    const page = await listWorkoutHistory(
      me,
      { cursor: null, limit: 20 },
      { bodyPart: "LEGS" },
    );
    expect(page.items.map((item) => item.id)).toEqual([legs]);
  });

  it("絞り込んだままでもカーソルで続きが取れる", async () => {
    const legs: string[] = [];
    for (let i = 0; i < 3; i++) {
      legs.push(await createWorkout(me, { exerciseIds: [SQUAT] }));
      await createWorkout(me, { exerciseIds: [BENCH] });
    }

    const first = await listWorkoutHistory(
      me,
      { cursor: null, limit: 2 },
      { bodyPart: "LEGS" },
    );
    const second = await listWorkoutHistory(
      me,
      { cursor: first.nextCursor, limit: 2 },
      { bodyPart: "LEGS" },
    );
    expect([...first.items, ...second.items].map((item) => item.id)).toEqual(
      [...legs].reverse(),
    );
    expect(second.nextCursor).toBeNull();
  });
});

describe("listWorkoutDays", () => {
  it("その月にワークアウトをした日を、重複なく古い順に返す（月末・月初の境目も正しく分ける）", async () => {
    await createWorkout(me, { performedOn: "2026-10-31" });
    await createWorkout(me, { performedOn: "2026-11-30" });
    await createWorkout(me, { performedOn: "2026-11-01" });
    await createWorkout(me, { performedOn: "2026-11-01" });
    await createWorkout(me, { performedOn: "2026-12-01" });

    expect(await listWorkoutDays(me, "2026-11")).toEqual([
      "2026-11-01",
      "2026-11-30",
    ]);
    expect(await listWorkoutDays(me, "2026-12")).toEqual(["2026-12-01"]);
  });

  it("他人のワークアウトと、記録中のワークアウトの日は含めない", async () => {
    await createWorkout(other, { performedOn: "2026-11-10" });
    await createWorkout(me, { performedOn: "2026-11-11", finished: false });

    expect(await listWorkoutDays(me, "2026-11")).toEqual([]);
  });
});
