import { beforeEach, describe, expect, it } from "vitest";
import { newId } from "@/lib/id";
import type { ChangeInput } from "@/lib/validation/workout-sync";
import { db } from "@/server/db";
import { PRESET_EXERCISES } from "@/server/exercises/presets";
import { getOfflineData } from "./offline-data";
import { applyChanges } from "./sync-service";

const preset = (name: string) =>
  PRESET_EXERCISES.find((e) => e.name === name)!.id;
const BENCH = preset("ベンチプレス");
const PUSH_UP = preset("腕立て伏せ");
const PLANK = preset("プランク");
const RUNNING = preset("ランニング");

const NOW = new Date("2026-11-30T12:00:00.000Z");

/** 11 月 day 日 10:00（UTC） */
const day = (d: number, minutes = 0) =>
  new Date(Date.UTC(2026, 10, d, 10, minutes)).toISOString();

type SetValues = {
  weightKg?: number | null;
  reps?: number | null;
  durationSeconds?: number | null;
  completed?: boolean;
};

/**
 * 11 月 d 日に 1 種目のワークアウトを行った変更を作る。
 * finished: false なら記録中のまま。返り値のセット ID は sets と同じ順
 */
function workoutOn(
  d: number,
  exerciseId: string,
  sets: SetValues[],
  { finished = true } = {},
) {
  const workoutId = newId();
  const weId = newId();
  const setIds = sets.map(() => newId());
  const changes: ChangeInput[] = [
    {
      changeId: newId(),
      entity: "workout",
      op: "upsert",
      id: workoutId,
      clientUpdatedAt: day(d),
      data: {
        performedOn: `2026-11-${String(d).padStart(2, "0")}`,
        startedAt: day(d),
        finishedAt: finished ? day(d, 59) : null,
        note: "",
      },
    },
    {
      changeId: newId(),
      entity: "workoutExercise",
      op: "upsert",
      id: weId,
      clientUpdatedAt: day(d),
      data: { workoutId, exerciseId, sortOrder: 0, restSeconds: 90 },
    },
    ...sets.map((s, i): ChangeInput => ({
      changeId: newId(),
      entity: "set",
      op: "upsert",
      id: setIds[i],
      clientUpdatedAt: day(d, i + 1),
      data: {
        workoutExerciseId: weId,
        sortOrder: i,
        weightKg: s.weightKg ?? null,
        reps: s.reps ?? null,
        durationSeconds: s.durationSeconds ?? null,
        distanceM: null,
        completedAt: s.completed === false ? null : day(d, i + 1),
      },
    })),
  ];
  return { workoutId, weId, setIds, changes };
}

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

let me: string;
let other: string;

beforeEach(async () => {
  me = await createUser("me");
  other = await createUser("other");
});

/** 送って、返ってきた自己ベストの更新を { setId: types } にする */
async function send(userId: string, changes: ChangeInput[]) {
  const response = await applyChanges(userId, changes, NOW);
  return Object.fromEntries(
    response.personalRecords.map((pr) => [pr.setId, pr.types]),
  );
}

describe("同期で返す自己ベストの更新（F-33）", () => {
  it("前のワークアウトより重いセットは、最大重量と推定 1RM の更新として返る", async () => {
    await send(me, workoutOn(20, BENCH, [{ weightKg: 80, reps: 8 }]).changes);
    const today = workoutOn(25, BENCH, [
      { weightKg: 70, reps: 8 },
      { weightKg: 82.5, reps: 8 },
    ]);
    const response = await applyChanges(me, today.changes, NOW);
    expect(response.personalRecords).toEqual([
      {
        setId: today.setIds[1],
        workoutExerciseId: today.weId,
        exerciseId: BENCH,
        types: ["maxWeight", "estimated1rm"],
      },
    ]);
  });

  it("同じ重量で回数が増えれば、回数の更新として返る", async () => {
    await send(me, workoutOn(20, BENCH, [{ weightKg: 80, reps: 8 }]).changes);
    const today = workoutOn(25, BENCH, [{ weightKg: 80, reps: 10 }]);
    expect(await send(me, today.changes)).toEqual({
      [today.setIds[0]]: ["estimated1rm", "reps"],
    });
  });

  it("その種目の初めてのワークアウトでは、前のセットより重くても返らない", async () => {
    const first = workoutOn(25, BENCH, [
      { weightKg: 60, reps: 10 },
      { weightKg: 70, reps: 10 },
    ]);
    expect(await send(me, first.changes)).toEqual({});
  });

  it("同じワークアウトの前のセットとは比べない", async () => {
    await send(me, workoutOn(20, BENCH, [{ weightKg: 80, reps: 8 }]).changes);
    const today = workoutOn(25, BENCH, [
      { weightKg: 82.5, reps: 8 },
      { weightKg: 85, reps: 8 },
    ]);
    // どちらも前のワークアウトの 80kg を超えるので、両方が更新
    const result = await send(me, today.changes);
    expect(Object.keys(result).sort()).toEqual([...today.setIds].sort());
  });

  it("あとから送ったワークアウトでも、開始時刻がより前のワークアウトとだけ比べる", async () => {
    // 先に 25 日（100kg）を送り、あとから 20 日（90kg）を送る
    await send(me, workoutOn(25, BENCH, [{ weightKg: 100, reps: 5 }]).changes);
    const earlier = workoutOn(20, BENCH, [{ weightKg: 90, reps: 5 }]);
    expect(await send(me, earlier.changes)).toEqual({});
  });

  it("未完了のセット・有酸素は返らない", async () => {
    await send(me, workoutOn(20, BENCH, [{ weightKg: 80, reps: 8 }]).changes);
    await send(me, workoutOn(20, RUNNING, [{ durationSeconds: 600 }]).changes);
    const today = workoutOn(25, BENCH, [
      { weightKg: 100, reps: 8, completed: false },
    ]);
    const run = workoutOn(26, RUNNING, [{ durationSeconds: 1800 }]);
    expect(await send(me, today.changes)).toEqual({});
    expect(await send(me, run.changes)).toEqual({});
  });

  it("自重は回数、時間種目は時間の更新として返る", async () => {
    await send(me, workoutOn(20, PUSH_UP, [{ reps: 20 }]).changes);
    await send(me, workoutOn(20, PLANK, [{ durationSeconds: 60 }]).changes);
    const pushUp = workoutOn(25, PUSH_UP, [{ reps: 25 }]);
    const plank = workoutOn(26, PLANK, [{ durationSeconds: 90 }]);
    expect(await send(me, pushUp.changes)).toEqual({
      [pushUp.setIds[0]]: ["reps"],
    });
    expect(await send(me, plank.changes)).toEqual({
      [plank.setIds[0]]: ["duration"],
    });
  });

  it("他人の記録とは比べない", async () => {
    await send(
      other,
      workoutOn(20, BENCH, [{ weightKg: 50, reps: 5 }]).changes,
    );
    const mine = workoutOn(25, BENCH, [{ weightKg: 80, reps: 8 }]);
    expect(await send(me, mine.changes)).toEqual({});
  });
});

describe("offline-data の自己ベストの現在値", () => {
  it("終了済みのワークアウトから作り、記録中のワークアウトは含めない", async () => {
    await send(
      me,
      workoutOn(20, BENCH, [
        { weightKg: 80, reps: 8 },
        { weightKg: 70, reps: 12 },
        { weightKg: 90, reps: 3, completed: false },
      ]).changes,
    );
    await send(me, workoutOn(21, RUNNING, [{ durationSeconds: 600 }]).changes);
    await send(
      me,
      workoutOn(25, BENCH, [{ weightKg: 100, reps: 5 }], { finished: false })
        .changes,
    );

    const { personalRecords } = await getOfflineData(me);
    expect(personalRecords).toEqual([
      {
        exerciseId: BENCH,
        kind: "WEIGHT",
        bests: {
          maxWeightKg: 80,
          estimated1rm: 101.33,
          repsByWeight: { "80": 8, "70": 12 },
          durationByWeight: {},
        },
      },
    ]);
    expect((await getOfflineData(other)).personalRecords).toEqual([]);
  });
});
