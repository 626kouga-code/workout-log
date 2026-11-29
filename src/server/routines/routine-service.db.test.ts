import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import type { RoutineData } from "@/lib/validation/routine";
import { db } from "@/server/db";
import {
  createExercise,
  deleteExercise,
  hideExercise,
} from "@/server/exercises/exercise-service";
import { PRESET_EXERCISES } from "@/server/exercises/presets";
import { getOfflineData } from "@/server/workouts/offline-data";
import {
  createRoutine,
  deleteRoutine,
  getRoutine,
  listRoutineDetails,
  updateRoutine,
} from "./routine-service";

const preset = (name: string) =>
  PRESET_EXERCISES.find((e) => e.name === name)!.id;
const BENCH = preset("ベンチプレス");
const PUSH_UP = preset("腕立て伏せ");
const PLANK = preset("プランク");
const RUNNING = preset("ランニング");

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

async function catchAppError(promise: Promise<unknown>): Promise<AppError> {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  return error as AppError;
}

const item = (
  exerciseId: string,
  override: Partial<RoutineData["items"][number]> = {},
): RoutineData["items"][number] => ({
  exerciseId,
  targetSets: 3,
  targetReps: 10,
  targetWeightKg: 60,
  restSeconds: 90,
  ...override,
});

const chestDay = (): RoutineData => ({
  name: "胸の日",
  items: [
    item(BENCH),
    item(PUSH_UP, { targetReps: 15, targetWeightKg: null, restSeconds: 60 }),
  ],
});

let me: string;
let other: string;

beforeEach(async () => {
  me = await createUser("me");
  other = await createUser("other");
});

describe("作成・取得", () => {
  it("名前と項目を並び順どおりに保存し、種目名つきで読める", async () => {
    const id = await createRoutine(me, chestDay());
    expect(await getRoutine(me, id)).toEqual({
      id,
      name: "胸の日",
      items: [
        {
          exerciseId: BENCH,
          exerciseName: "ベンチプレス",
          kind: "WEIGHT",
          targetSets: 3,
          targetReps: 10,
          targetWeightKg: 60,
          restSeconds: 90,
        },
        {
          exerciseId: PUSH_UP,
          exerciseName: "腕立て伏せ",
          kind: "BODYWEIGHT",
          targetSets: 3,
          targetReps: 15,
          targetWeightKg: null,
          restSeconds: 60,
        },
      ],
    });
    const rows = await db.routineItem.findMany({
      where: { routineId: id },
      orderBy: { sortOrder: "asc" },
    });
    expect(rows.map((row) => row.sortOrder)).toEqual([0, 1]);
  });

  it("同じ種目を 2 回入れてもよい", async () => {
    const id = await createRoutine(me, {
      name: "ベンチ 2 回",
      items: [item(BENCH), item(BENCH, { targetWeightKg: 50 })],
    });
    expect((await getRoutine(me, id)).items).toHaveLength(2);
  });

  it("時間・有酸素の種目は回数なしで保存できる", async () => {
    const id = await createRoutine(me, {
      name: "体幹と有酸素",
      items: [
        item(PLANK, { targetReps: null, targetWeightKg: 5 }),
        item(RUNNING, {
          targetSets: 1,
          targetReps: null,
          targetWeightKg: null,
        }),
      ],
    });
    expect((await getRoutine(me, id)).items.map((i) => i.targetReps)).toEqual([
      null,
      null,
    ]);
  });

  it("自分の種目（非表示にしたものも）を使える", async () => {
    const mine = await createExercise(me, {
      name: "フロントスクワット",
      bodyPart: "LEGS",
      kind: "WEIGHT",
    });
    await hideExercise(me, mine.id);
    const id = await createRoutine(me, { name: "脚", items: [item(mine.id)] });
    expect((await getRoutine(me, id)).items[0].exerciseName).toBe(
      "フロントスクワット",
    );
  });

  it("一覧は本人のものだけを、更新の新しい順に返す", async () => {
    const first = await createRoutine(me, chestDay());
    const second = await createRoutine(me, {
      name: "背中の日",
      items: [item(BENCH)],
    });
    await createRoutine(other, {
      name: "他人のメニュー",
      items: [item(BENCH)],
    });
    // 最初のメニューを更新すると先頭に来る
    await updateRoutine(me, first, chestDay());

    expect(
      (await listRoutineDetails(me)).map((r) => [r.id, r.name, r.items.length]),
    ).toEqual([
      [first, "胸の日", 2],
      [second, "背中の日", 1],
    ]);
  });

  it("一覧の項目は、並び順どおりに種目の情報と目標値を持つ（非表示の種目も）", async () => {
    const mine = await createExercise(me, {
      name: "フロントスクワット",
      bodyPart: "LEGS",
      kind: "WEIGHT",
    });
    await hideExercise(me, mine.id);
    const id = await createRoutine(me, {
      name: "脚",
      items: [
        item(mine.id, { targetWeightKg: 40 }),
        item(PLANK, {
          targetReps: null,
          targetWeightKg: null,
          restSeconds: 30,
        }),
      ],
    });
    const [routine] = await listRoutineDetails(me);
    expect(routine).toEqual({
      id,
      name: "脚",
      items: [
        {
          exercise: {
            id: mine.id,
            name: "フロントスクワット",
            bodyPart: "LEGS",
            kind: "WEIGHT",
            isPreset: false,
            hidden: true,
          },
          targetSets: 3,
          targetReps: 10,
          targetWeightKg: 40,
          restSeconds: 90,
        },
        {
          exercise: expect.objectContaining({
            id: PLANK,
            kind: "TIMED",
            isPreset: true,
          }),
          targetSets: 3,
          targetReps: null,
          targetWeightKg: null,
          restSeconds: 30,
        },
      ],
    });
  });
});

describe("種目と目標値の組み合わせ", () => {
  it.each([
    [
      "他人の種目",
      async () =>
        (
          await createExercise(other, {
            name: "他人の種目",
            bodyPart: "LEGS",
            kind: "WEIGHT",
          })
        ).id,
      {},
      "items.0.exerciseId",
    ],
    ["存在しない種目", async () => newId(), {}, "items.0.exerciseId"],
    [
      "重量の種目で回数なし",
      async () => BENCH,
      { targetReps: null },
      "items.0.targetReps",
    ],
    [
      "時間の種目に回数",
      async () => PLANK,
      { targetReps: 10 },
      "items.0.targetReps",
    ],
    [
      "有酸素の種目に重量",
      async () => RUNNING,
      { targetReps: null, targetWeightKg: 10 },
      "items.0.targetWeightKg",
    ],
  ])(
    "%s は VALIDATION_ERROR で、作られない",
    async (_, exercise, override, field) => {
      const exerciseId = await exercise();
      const error = await catchAppError(
        createRoutine(me, {
          name: "だめ",
          items: [item(exerciseId, override)],
        }),
      );
      expect(error.code).toBe("VALIDATION_ERROR");
      expect(Object.keys(error.fieldErrors ?? {})).toEqual([field]);
      expect(await db.routine.count()).toBe(0);
    },
  );
});

describe("更新（項目をまとめて置き換え）", () => {
  it("名前を変え、項目の追加・削除・並べ替えができる", async () => {
    const id = await createRoutine(me, chestDay());
    await updateRoutine(me, id, {
      name: "胸と体幹",
      items: [
        item(PLANK, { targetReps: null, targetWeightKg: null }),
        item(BENCH, { targetSets: 5 }),
      ],
    });
    const routine = await getRoutine(me, id);
    expect(routine.name).toBe("胸と体幹");
    expect(routine.items.map((i) => [i.exerciseName, i.targetSets])).toEqual([
      ["プランク", 3],
      ["ベンチプレス", 5],
    ]);
    expect(await db.routineItem.count({ where: { routineId: id } })).toBe(2);
  });

  it("入力が不正なら、前の項目のまま変わらない", async () => {
    const id = await createRoutine(me, chestDay());
    await catchAppError(
      updateRoutine(me, id, { name: "壊す", items: [item(newId())] }),
    );
    const routine = await getRoutine(me, id);
    expect(routine.name).toBe("胸の日");
    expect(routine.items).toHaveLength(2);
  });
});

describe("削除", () => {
  it("メニューと項目が消える", async () => {
    const id = await createRoutine(me, chestDay());
    await deleteRoutine(me, id);
    expect(await db.routine.count({ where: { id } })).toBe(0);
    expect(await db.routineItem.count({ where: { routineId: id } })).toBe(0);
  });

  it("メニューで使っている種目は削除できない（CONFLICT）", async () => {
    const mine = await createExercise(me, {
      name: "フロントスクワット",
      bodyPart: "LEGS",
      kind: "WEIGHT",
    });
    await createRoutine(me, { name: "脚", items: [item(mine.id)] });
    const error = await catchAppError(deleteExercise(me, mine.id));
    expect(error.code).toBe("CONFLICT");
    expect(await db.exercise.count({ where: { id: mine.id } })).toBe(1);
  });
});

describe("他人のメニューには、どの操作も NOT_FOUND（存在を知らせない・DB も変わらない）", () => {
  let others: string;
  beforeEach(async () => {
    others = await createRoutine(other, chestDay());
  });

  const expectUnchanged = async () => {
    const routine = await getRoutine(other, others);
    expect(routine.name).toBe("胸の日");
    expect(routine.items).toHaveLength(2);
  };

  it("読めない", async () => {
    expect((await catchAppError(getRoutine(me, others))).code).toBe(
      "NOT_FOUND",
    );
  });

  it("変えられない", async () => {
    const error = await catchAppError(
      updateRoutine(me, others, { name: "乗っ取り", items: [item(BENCH)] }),
    );
    expect(error.code).toBe("NOT_FOUND");
    await expectUnchanged();
  });

  it("消せない", async () => {
    const error = await catchAppError(deleteRoutine(me, others));
    expect(error.code).toBe("NOT_FOUND");
    await expectUnchanged();
  });

  it("存在しない ID も同じ NOT_FOUND", async () => {
    for (const operation of [
      () => getRoutine(me, newId()),
      () => updateRoutine(me, newId(), chestDay()),
      () => deleteRoutine(me, newId()),
    ]) {
      expect((await catchAppError(operation())).code).toBe("NOT_FOUND");
    }
  });
});

describe("端末用データ（GET /api/workouts/offline-data）", () => {
  it("本人のメニューを項目つきで含める", async () => {
    const id = await createRoutine(me, chestDay());
    await createRoutine(other, chestDay());
    const { routines } = await getOfflineData(me);
    expect(routines).toHaveLength(1);
    expect(routines[0]).toMatchObject({ id, name: "胸の日" });
    expect(routines[0].items.map((i) => i.exercise.name)).toEqual([
      "ベンチプレス",
      "腕立て伏せ",
    ]);
  });
});
