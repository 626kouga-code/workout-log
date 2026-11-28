import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import type { WorkoutEdit } from "@/lib/validation/workout-edit";
import type { ChangeInput } from "@/lib/validation/workout-sync";
import { db } from "@/server/db";
import { PRESET_EXERCISES } from "@/server/exercises/presets";
import { deleteWorkout, getWorkoutDetail, updateWorkout } from "./edit-service";
import { applyChanges } from "./sync-service";

const BENCH = PRESET_EXERCISES.find((e) => e.name === "ベンチプレス")!.id;
const RUNNING = PRESET_EXERCISES.find((e) => e.name === "ランニング")!.id;

const STARTED = new Date("2026-11-25T01:00:00.000Z");
const FINISHED = new Date("2026-11-25T01:45:00.000Z");
const NOW = new Date("2026-11-26T00:00:00.000Z");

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

type Created = {
  workout: string;
  bench: string;
  running: string;
  benchSets: [string, string];
  runningSet: string;
};

/** ベンチプレス（完了 1・未完了 1）とランニング（完了 1）のワークアウトを作る */
async function createWorkout(
  userId: string,
  { finished = true }: { finished?: boolean } = {},
): Promise<Created> {
  const ids: Created = {
    workout: newId(),
    bench: newId(),
    running: newId(),
    benchSets: [newId(), newId()],
    runningSet: newId(),
  };
  const at = STARTED;
  await db.workout.create({
    data: {
      id: ids.workout,
      userId,
      performedOn: new Date("2026-11-25T00:00:00.000Z"),
      startedAt: STARTED,
      finishedAt: finished ? FINISHED : null,
      note: "メモ",
      clientUpdatedAt: at,
      exercises: {
        create: [
          {
            id: ids.bench,
            exerciseId: BENCH,
            sortOrder: 0,
            clientUpdatedAt: at,
            sets: {
              create: [
                {
                  id: ids.benchSets[0],
                  sortOrder: 0,
                  weightKg: 80,
                  reps: 8,
                  completedAt: at,
                  clientUpdatedAt: at,
                },
                {
                  id: ids.benchSets[1],
                  sortOrder: 1,
                  weightKg: 80,
                  reps: null,
                  completedAt: null,
                  clientUpdatedAt: at,
                },
              ],
            },
          },
          {
            id: ids.running,
            exerciseId: RUNNING,
            sortOrder: 1,
            clientUpdatedAt: at,
            sets: {
              create: [
                {
                  id: ids.runningSet,
                  sortOrder: 0,
                  durationSeconds: 1200,
                  distanceM: 3000,
                  completedAt: at,
                  clientUpdatedAt: at,
                },
              ],
            },
          },
        ],
      },
    },
  });
  return ids;
}

/** 何も変えない編集内容 */
function unchanged(ids: Created): WorkoutEdit {
  return {
    performedOn: "2026-11-25",
    note: "メモ",
    exercises: [
      {
        id: ids.bench,
        sets: [
          {
            id: ids.benchSets[0],
            weightKg: 80,
            reps: 8,
            durationSeconds: null,
            distanceM: null,
          },
          {
            id: ids.benchSets[1],
            weightKg: 80,
            reps: null,
            durationSeconds: null,
            distanceM: null,
          },
        ],
      },
      {
        id: ids.running,
        sets: [
          {
            id: ids.runningSet,
            weightKg: null,
            reps: null,
            durationSeconds: 1200,
            distanceM: 3000,
          },
        ],
      },
    ],
  };
}

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

let me: string;
let other: string;

beforeEach(async () => {
  me = await createUser("me");
  other = await createUser("other");
});

describe("getWorkoutDetail", () => {
  it("種目とセットを並び順で返す", async () => {
    const ids = await createWorkout(me);
    const detail = await getWorkoutDetail(me, ids.workout);

    expect(detail).toMatchObject({
      id: ids.workout,
      performedOn: "2026-11-25",
      startedAt: STARTED.toISOString(),
      finishedAt: FINISHED.toISOString(),
      note: "メモ",
    });
    expect(detail.exercises.map((e) => [e.name, e.kind])).toEqual([
      ["ベンチプレス", "WEIGHT"],
      ["ランニング", "CARDIO"],
    ]);
    expect(detail.exercises[0].sets).toEqual([
      {
        id: ids.benchSets[0],
        weightKg: 80,
        reps: 8,
        durationSeconds: null,
        distanceM: null,
        completed: true,
      },
      {
        id: ids.benchSets[1],
        weightKg: 80,
        reps: null,
        durationSeconds: null,
        distanceM: null,
        completed: false,
      },
    ]);
  });

  it("他人のもの・記録中のもの・存在しないものは NOT_FOUND", async () => {
    const others = await createWorkout(other);
    const inProgress = await createWorkout(me, { finished: false });
    await expectAppError(getWorkoutDetail(me, others.workout), "NOT_FOUND");
    await expectAppError(getWorkoutDetail(me, inProgress.workout), "NOT_FOUND");
    await expectAppError(getWorkoutDetail(me, newId()), "NOT_FOUND");
  });
});

describe("updateWorkout", () => {
  it("実施日・メモ・セットの値を直し、書き換えた行の clientUpdatedAt を今にする", async () => {
    const ids = await createWorkout(me);
    const input = unchanged(ids);
    input.performedOn = "2026-11-24";
    input.note = "フォームを意識";
    input.exercises[0].sets[0].weightKg = 82.5;
    input.exercises[0].sets[0].reps = 6;

    await updateWorkout(me, ids.workout, input, NOW);

    const workout = await db.workout.findUniqueOrThrow({
      where: { id: ids.workout },
    });
    expect(workout.performedOn.toISOString().slice(0, 10)).toBe("2026-11-24");
    expect(workout.note).toBe("フォームを意識");
    expect(workout.clientUpdatedAt).toEqual(NOW);
    const set = await db.workoutSet.findUniqueOrThrow({
      where: { id: ids.benchSets[0] },
    });
    expect(Number(set.weightKg)).toBe(82.5);
    expect(set.reps).toBe(6);
    expect(set.clientUpdatedAt).toEqual(NOW);
    // 完了状態はそのまま
    expect(set.completedAt).toEqual(STARTED);
  });

  it("入力にないセット・種目は消し、削除したことを覚えておく", async () => {
    const ids = await createWorkout(me);
    const input = unchanged(ids);
    input.exercises = [{ id: ids.bench, sets: [input.exercises[0].sets[0]] }];

    await updateWorkout(me, ids.workout, input, NOW);

    expect(
      (
        await db.workoutExercise.findMany({ where: { workoutId: ids.workout } })
      ).map((we) => we.id),
    ).toEqual([ids.bench]);
    expect(
      (
        await db.workoutSet.findMany({
          where: { workoutExerciseId: { in: [ids.bench, ids.running] } },
        })
      ).map((set) => set.id),
    ).toEqual([ids.benchSets[0]]);
    const records = await db.deletedRecord.findMany({ where: { userId: me } });
    expect(records.map((r) => `${r.entity}:${r.id}`).sort()).toEqual(
      [
        `set:${ids.benchSets[1]}`,
        `workoutExercise:${ids.running}`,
        `set:${ids.runningSet}`,
      ].sort(),
    );
  });

  it("他人のワークアウトは変更できない（NOT_FOUND で、DB も変わらない）", async () => {
    const ids = await createWorkout(other);
    const input = unchanged(ids);
    input.note = "書き換え";
    input.exercises = [];

    await expectAppError(
      updateWorkout(me, ids.workout, input, NOW),
      "NOT_FOUND",
    );

    const workout = await db.workout.findUniqueOrThrow({
      where: { id: ids.workout },
    });
    expect(workout.note).toBe("メモ");
    expect(
      await db.workoutExercise.count({ where: { workoutId: ids.workout } }),
    ).toBe(2);
  });

  it("記録中のワークアウトは変更できない（記録画面で扱う）", async () => {
    const ids = await createWorkout(me, { finished: false });
    await expectAppError(
      updateWorkout(me, ids.workout, unchanged(ids), NOW),
      "NOT_FOUND",
    );
  });

  it("ほかのワークアウトのセット・種目の ID は受け付けない", async () => {
    const mine = await createWorkout(me);
    const another = await createWorkout(me);
    const input = unchanged(mine);
    input.exercises[0].sets[0].id = another.benchSets[0];
    await expectAppError(
      updateWorkout(me, mine.workout, input, NOW),
      "VALIDATION_ERROR",
    );

    const input2 = unchanged(mine);
    input2.exercises[0].id = another.bench;
    await expectAppError(
      updateWorkout(me, mine.workout, input2, NOW),
      "VALIDATION_ERROR",
    );
  });

  it("種別に合わない値・完了したセットの必須の空欄は受け付けない", async () => {
    const ids = await createWorkout(me);
    const wrongField = unchanged(ids);
    wrongField.exercises[0].sets[0].distanceM = 100;
    await expectAppError(
      updateWorkout(me, ids.workout, wrongField, NOW),
      "VALIDATION_ERROR",
    );

    const emptied = unchanged(ids);
    emptied.exercises[0].sets[0].reps = null;
    await expectAppError(
      updateWorkout(me, ids.workout, emptied, NOW),
      "VALIDATION_ERROR",
    );

    // 未完了のセットは空欄のままでよい
    await updateWorkout(me, ids.workout, unchanged(ids), NOW);
  });

  it("編集したあとに端末の古い変更が届いても、上書きされない", async () => {
    const ids = await createWorkout(me);
    const input = unchanged(ids);
    input.exercises[0].sets[0].weightKg = 90;
    await updateWorkout(me, ids.workout, input, NOW);

    const response = await applyChanges(
      me,
      [
        <ChangeInput>{
          changeId: newId(),
          entity: "set",
          op: "upsert",
          id: ids.benchSets[0],
          clientUpdatedAt: "2026-11-25T02:00:00.000Z",
          data: {
            workoutExerciseId: ids.bench,
            sortOrder: 0,
            weightKg: 70,
            reps: 8,
            durationSeconds: null,
            distanceM: null,
            completedAt: STARTED.toISOString(),
          },
        },
      ],
      NOW,
    );
    expect(response.results[0].status).toBe("ignored");
    const set = await db.workoutSet.findUniqueOrThrow({
      where: { id: ids.benchSets[0] },
    });
    expect(Number(set.weightKg)).toBe(90);
  });
});

describe("deleteWorkout", () => {
  it("種目・セットごと消し、古い変更が届いても復活しない", async () => {
    const ids = await createWorkout(me);
    await deleteWorkout(me, ids.workout, NOW);

    expect(await db.workout.count({ where: { id: ids.workout } })).toBe(0);
    expect(
      await db.workoutSet.count({
        where: { workoutExerciseId: { in: [ids.bench, ids.running] } },
      }),
    ).toBe(0);
    expect(await db.deletedRecord.count({ where: { userId: me } })).toBe(6);

    const response = await applyChanges(
      me,
      [
        <ChangeInput>{
          changeId: newId(),
          entity: "workout",
          op: "upsert",
          id: ids.workout,
          clientUpdatedAt: "2026-11-25T02:00:00.000Z",
          data: {
            performedOn: "2026-11-25",
            startedAt: STARTED.toISOString(),
            finishedAt: FINISHED.toISOString(),
            note: "",
          },
        },
      ],
      NOW,
    );
    expect(response.results[0].status).toBe("ignored");
    expect(await db.workout.count({ where: { id: ids.workout } })).toBe(0);
  });

  it("他人のワークアウトは削除できない（NOT_FOUND で、DB も変わらない）", async () => {
    const ids = await createWorkout(other);
    await expectAppError(deleteWorkout(me, ids.workout, NOW), "NOT_FOUND");
    expect(await db.workout.count({ where: { id: ids.workout } })).toBe(1);
    expect(await db.deletedRecord.count()).toBe(0);
  });

  it("記録中のワークアウトは削除できない", async () => {
    const ids = await createWorkout(me, { finished: false });
    await expectAppError(deleteWorkout(me, ids.workout, NOW), "NOT_FOUND");
  });
});
