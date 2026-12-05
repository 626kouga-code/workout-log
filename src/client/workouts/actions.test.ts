import { beforeEach, describe, expect, it } from "vitest";
import type { ExerciseItem } from "@/lib/exercise";
import type { ChangeInput } from "@/lib/validation/workout-sync";
import type { OfflineRoutine } from "@/server/routines/routine-service";
import {
  addExercise,
  addSet,
  finishWorkout,
  forgetLocalWorkout,
  IN_PROGRESS_MESSAGE,
  moveExercise,
  nextStamp,
  removeExercise,
  startWorkout,
  startWorkoutFromRoutine,
  stepWeight,
  toggleComplete,
  updateSet,
} from "./actions";
import { localDb } from "./local-db";
import { BENCH, clearLocalDb, PUSH_UP } from "./test-helpers";

async function outbox(): Promise<ChangeInput[]> {
  return (await localDb.outbox.orderBy("seq").toArray()).map(
    (item) => item.change,
  );
}

async function setsOf(workoutExerciseId: string) {
  return (
    await localDb.sets
      .where("workoutExerciseId")
      .equals(workoutExerciseId)
      .toArray()
  ).sort((a, b) => a.sortOrder - b.sortOrder);
}

beforeEach(async () => {
  await clearLocalDb();
  await localDb.exercises.bulkPut([BENCH, PUSH_UP]);
});

describe("ワークアウトの開始・終了", () => {
  it("開始すると端末に保存し、送信待ちに積む", async () => {
    // 日本時間では 11/26 0:30
    const now = new Date("2026-11-25T15:30:00Z");
    const workout = await startWorkout(now);
    expect(workout).toMatchObject({
      performedOn: "2026-11-26",
      startedAt: now.toISOString(),
      finishedAt: null,
      note: "",
    });
    expect(await localDb.workouts.get(workout.id)).toEqual(workout);
    expect(await outbox()).toEqual([
      expect.objectContaining({
        entity: "workout",
        op: "upsert",
        id: workout.id,
      }),
    ]);
  });

  it("記録中のものがあれば、新しく作らずにそれを返す", async () => {
    const first = await startWorkout();
    const second = await startWorkout();
    expect(second.id).toBe(first.id);
    expect(await localDb.workouts.count()).toBe(1);
  });

  it("終了すると終了時刻を入れて送る", async () => {
    const workout = await startWorkout(new Date("2026-11-26T01:00:00Z"));
    await finishWorkout(workout.id, new Date("2026-11-26T02:00:00Z"));
    const changes = await outbox();
    expect(changes.at(-1)).toMatchObject({
      entity: "workout",
      data: { finishedAt: "2026-11-26T02:00:00.000Z" },
    });
  });
});

describe("メニューから開始", () => {
  const PLANK: ExerciseItem = {
    id: "0190a000-0000-7000-8000-000000000003",
    name: "プランク",
    bodyPart: "ABS",
    kind: "TIMED",
    isPreset: true,
    hidden: false,
  };
  const RUNNING: ExerciseItem = {
    id: "0190a000-0000-7000-8000-000000000004",
    name: "ランニング",
    bodyPart: "CARDIO",
    kind: "CARDIO",
    isPreset: true,
    hidden: false,
  };
  const routine: OfflineRoutine = {
    id: "0190a000-0000-7000-8000-0000000000aa",
    name: "全身",
    items: [
      {
        exercise: BENCH,
        targetSets: 3,
        targetReps: 10,
        targetWeightKg: 60,
        restSeconds: 120,
      },
      {
        exercise: PLANK,
        targetSets: 2,
        targetReps: null,
        targetWeightKg: 5,
        restSeconds: 30,
      },
      {
        exercise: RUNNING,
        targetSets: 1,
        // 古いデータで種別に合わない値が残っていても、使える項目だけを入れる
        targetReps: 10,
        targetWeightKg: 10,
        restSeconds: 90,
      },
    ],
  };

  it("メニューの順に種目を入れ、目標セット数の分だけ目標値のセットを作る", async () => {
    const now = new Date("2026-11-25T15:30:00Z");
    const workout = await startWorkoutFromRoutine(routine, now);
    expect(workout).toMatchObject({
      performedOn: "2026-11-26",
      startedAt: now.toISOString(),
      finishedAt: null,
    });

    const items = (
      await localDb.workoutExercises
        .where("workoutId")
        .equals(workout.id)
        .toArray()
    ).sort((a, b) => a.sortOrder - b.sortOrder);
    expect(
      items.map((i) => [i.exerciseId, i.sortOrder, i.restSeconds]),
    ).toEqual([
      [BENCH.id, 0, 120],
      [PLANK.id, 1, 30],
      [RUNNING.id, 2, 90],
    ]);

    const values = async (id: string) =>
      (await setsOf(id)).map((set) => [
        set.weightKg,
        set.reps,
        set.durationSeconds,
        set.distanceM,
        set.completedAt,
      ]);
    expect(await values(items[0].id)).toEqual([
      [60, 10, null, null, null],
      [60, 10, null, null, null],
      [60, 10, null, null, null],
    ]);
    // 時間の種目は回数なし（加重だけ）、有酸素は重量も回数もなし
    expect(await values(items[1].id)).toEqual([
      [5, null, null, null, null],
      [5, null, null, null, null],
    ]);
    expect(await values(items[2].id)).toEqual([[null, null, null, null, null]]);
  });

  it("ワークアウト・種目・セットを、親から順に送信待ちに積む", async () => {
    await startWorkoutFromRoutine(routine);
    expect((await outbox()).map((change) => change.entity)).toEqual([
      "workout",
      "workoutExercise",
      "workoutExercise",
      "workoutExercise",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
    ]);
  });

  it("メニューの種目を端末の種目にも入れる（記録画面で名前を出すため）", async () => {
    await startWorkoutFromRoutine(routine);
    expect(await localDb.exercises.get(RUNNING.id)).toEqual(RUNNING);
  });

  it("記録中のものがあれば、作らずにエラーにする", async () => {
    await startWorkout();
    await expect(startWorkoutFromRoutine(routine)).rejects.toThrow(
      IN_PROGRESS_MESSAGE,
    );
    expect(await localDb.workouts.count()).toBe(1);
    expect(await localDb.workoutExercises.count()).toBe(0);
  });
});

describe("種目の追加", () => {
  it("前回の記録があれば、そのセット数と値で未完了のセットを作る", async () => {
    await localDb.previousRecords.put({
      exerciseId: BENCH.id,
      performedOn: "2026-11-20",
      restSeconds: 120,
      sets: [
        {
          weightKg: 60,
          reps: 10,
          durationSeconds: null,
          distanceM: null,
          completed: true,
        },
        {
          weightKg: 62.5,
          reps: 8,
          durationSeconds: null,
          distanceM: null,
          completed: true,
        },
      ],
    });
    const workout = await startWorkout();
    const item = await addExercise(workout.id, BENCH);

    expect(item.restSeconds).toBe(120);
    const sets = await setsOf(item.id);
    expect(
      sets.map((set) => [set.weightKg, set.reps, set.completedAt]),
    ).toEqual([
      [60, 10, null],
      [62.5, 8, null],
    ]);
    // 種目 1 件とセット 2 件を、親から順に積む
    expect((await outbox()).slice(1).map((change) => change.entity)).toEqual([
      "workoutExercise",
      "set",
      "set",
    ]);
  });

  it("前回の記録がなければ、空のセットを 1 つ作る", async () => {
    const workout = await startWorkout();
    const item = await addExercise(workout.id, BENCH);
    expect(item.restSeconds).toBe(90);
    const sets = await setsOf(item.id);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ weightKg: null, reps: null });
  });

  it("追加した順に並ぶ", async () => {
    const workout = await startWorkout();
    const a = await addExercise(workout.id, BENCH);
    const b = await addExercise(workout.id, PUSH_UP);
    expect([a.sortOrder, b.sortOrder]).toEqual([0, 1]);
  });
});

describe("種目の並べ替え・削除", () => {
  it("入れ替えた種目の並び順を送る", async () => {
    const workout = await startWorkout();
    const a = await addExercise(workout.id, BENCH);
    const b = await addExercise(workout.id, PUSH_UP);
    await localDb.outbox.clear();

    await moveExercise(b.id, -1);

    expect((await localDb.workoutExercises.get(a.id))?.sortOrder).toBe(1);
    expect((await localDb.workoutExercises.get(b.id))?.sortOrder).toBe(0);
    const changes = await outbox();
    expect(changes.map((change) => change.id).sort()).toEqual(
      [a.id, b.id].sort(),
    );
  });

  it("先頭をさらに上へは動かさない", async () => {
    const workout = await startWorkout();
    const a = await addExercise(workout.id, BENCH);
    await localDb.outbox.clear();
    await moveExercise(a.id, -1);
    expect(await outbox()).toEqual([]);
  });

  it("削除すると端末のセットも消し、送るのは種目の削除だけ", async () => {
    const workout = await startWorkout();
    const item = await addExercise(workout.id, BENCH);
    await addSet(item.id);
    await localDb.outbox.clear();

    await removeExercise(item.id);

    expect(await localDb.workoutExercises.get(item.id)).toBeUndefined();
    expect(await setsOf(item.id)).toEqual([]);
    expect(await outbox()).toEqual([
      expect.objectContaining({
        entity: "workoutExercise",
        op: "delete",
        id: item.id,
      }),
    ]);
  });
});

describe("セット", () => {
  async function benchSet() {
    const workout = await startWorkout();
    const item = await addExercise(workout.id, BENCH);
    const [set] = await setsOf(item.id);
    return { item, set };
  }

  it("セットを追加すると、直前のセットを複製する（未完了）", async () => {
    const { item, set } = await benchSet();
    await updateSet(set.id, { weightKg: 80, reps: 5 });
    await toggleComplete(set.id);

    const added = await addSet(item.id);

    expect(added).toMatchObject({
      weightKg: 80,
      reps: 5,
      sortOrder: 1,
      completedAt: null,
    });
  });

  it("±2.5kg で重量を変え、0〜999.75kg に収める", async () => {
    const { set } = await benchSet();
    await stepWeight(set.id, 2.5);
    expect((await localDb.sets.get(set.id))?.weightKg).toBe(2.5);
    await stepWeight(set.id, -2.5);
    await stepWeight(set.id, -2.5);
    expect((await localDb.sets.get(set.id))?.weightKg).toBe(0);
    await updateSet(set.id, { weightKg: 999 });
    await stepWeight(set.id, 2.5);
    expect((await localDb.sets.get(set.id))?.weightKg).toBe(999.75);
  });

  it("必要な項目が空なら完了にできない", async () => {
    const { set } = await benchSet();
    await updateSet(set.id, { weightKg: 60 });
    expect(await toggleComplete(set.id)).toBe(
      "完了にするには回数を入れてください",
    );
    expect((await localDb.sets.get(set.id))?.completedAt).toBeNull();
  });

  it("完了したセットの必須項目を空にしたら、未完了に戻す", async () => {
    const { set } = await benchSet();
    await updateSet(set.id, { weightKg: 60, reps: 10 });
    expect(await toggleComplete(set.id)).toBeNull();
    expect((await localDb.sets.get(set.id))?.completedAt).not.toBeNull();

    await updateSet(set.id, { reps: null });
    expect((await localDb.sets.get(set.id))?.completedAt).toBeNull();
  });

  it("値が変わらなければ送信待ちに積まない", async () => {
    const { set } = await benchSet();
    await updateSet(set.id, { weightKg: 60 });
    const before = await localDb.outbox.count();
    await updateSet(set.id, { weightKg: 60 });
    expect(await localDb.outbox.count()).toBe(before);
  });

  it("同じセットを続けて変えても、変更時刻は前より後になる", async () => {
    const { set } = await benchSet();
    await updateSet(set.id, { weightKg: 60 });
    await updateSet(set.id, { reps: 10 });
    await updateSet(set.id, { reps: 11 });
    const stamps = (await outbox())
      .filter((change) => change.id === set.id)
      .map((change) => Date.parse(String(change.clientUpdatedAt)));
    expect(stamps).toHaveLength(4);
    for (let i = 1; i < stamps.length; i++) {
      expect(stamps[i]).toBeGreaterThan(stamps[i - 1]);
    }
  });
});

describe("nextStamp", () => {
  it("端末の時計が戻っても、前の値より後にする", () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    expect(Date.parse(nextStamp(future))).toBe(Date.parse(future) + 1);
  });
});

describe("forgetLocalWorkout", () => {
  it("ワークアウトを種目・セットごと端末から消し、送信待ちには積まない", async () => {
    const workout = await startWorkout();
    const item = await addExercise(workout.id, BENCH);
    await addSet(item.id);
    const other = await addExercise(workout.id, PUSH_UP);
    await finishWorkout(workout.id);
    const queued = (await outbox()).length;

    await forgetLocalWorkout(workout.id);

    expect(await localDb.workouts.get(workout.id)).toBeUndefined();
    expect(await localDb.workoutExercises.count()).toBe(0);
    expect(await setsOf(item.id)).toEqual([]);
    expect(await setsOf(other.id)).toEqual([]);
    expect((await outbox()).length).toBe(queued);
  });
});
