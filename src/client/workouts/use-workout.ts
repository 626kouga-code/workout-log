"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { ExerciseItem, ExerciseKind } from "@/lib/exercise";
import {
  addSetToBests,
  emptyBests,
  type PersonalBests,
  type PersonalRecordType,
} from "@/lib/personal-records";
import {
  suggestNextWeight,
  targetRepsFor,
  type NextWeightSuggestion,
} from "@/lib/suggestions";
import type { PreviousRecord } from "@/server/workouts/offline-data";
import { personalRecordTypes } from "./personal-records";
import {
  localDb,
  type LocalSet,
  type LocalWorkout,
  type LocalWorkoutExercise,
} from "./local-db";

export type WorkoutExerciseView = {
  item: LocalWorkoutExercise;
  /** 端末に種目がなければ undefined（種目のデータを取る前など） */
  exercise: ExerciseItem | undefined;
  previous: PreviousRecord | undefined;
  /** 次の目標重量の提案（重量種目で、前回の記録に重量があるときだけ。F-36） */
  nextWeight: NextWeightSuggestion | null;
  sets: LocalSet[];
  /** セットごとの自己ベストの更新（更新したセットだけ。PR バッジ） */
  personalRecords: Record<string, PersonalRecordType[]>;
};

export type WorkoutView = {
  workout: LocalWorkout;
  exercises: WorkoutExerciseView[];
};

const bySortOrder = <T extends { sortOrder: number; id: string }>(a: T, b: T) =>
  a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);

/** 端末にあるワークアウトを、種目・セットごと読む */
export async function loadWorkout(id: string): Promise<WorkoutView | null> {
  const workout = await localDb.workouts.get(id);
  if (!workout) return null;
  const items = (
    await localDb.workoutExercises.where("workoutId").equals(id).toArray()
  ).sort(bySortOrder);
  const exerciseIds = items.map((item) => item.exerciseId);
  const [exercises, previous, bests, sets, routines] = await Promise.all([
    localDb.exercises.bulkGet(exerciseIds),
    localDb.previousRecords.bulkGet(exerciseIds),
    localDb.personalBests.bulkGet(exerciseIds),
    localDb.sets
      .where("workoutExerciseId")
      .anyOf(items.map((item) => item.id))
      .toArray(),
    localDb.routines.toArray(),
  ]);
  const [serverRecords, localHistory] = await Promise.all([
    localDb.serverPersonalRecords.bulkGet(sets.map((set) => set.id)),
    loadEarlierSets(workout, exerciseIds),
  ]);
  const serverBySet = new Map(
    sets.map((set, index) => [set.id, serverRecords[index]]),
  );
  return {
    workout,
    exercises: items.map((item, index) => {
      const itemSets = sets
        .filter((set) => set.workoutExerciseId === item.id)
        .sort(bySortOrder);
      const kind = exercises[index]?.kind;
      const personalRecords: Record<string, PersonalRecordType[]> = {};
      const merged = kind
        ? mergeBests(
            bests[index]?.bests,
            kind,
            localHistory.get(item.exerciseId) ?? [],
          )
        : undefined;
      for (const set of itemSets) {
        const types = personalRecordTypes(
          kind,
          merged,
          set,
          serverBySet.get(set.id),
        );
        if (types.length > 0) personalRecords[set.id] = types;
      }
      const prev = previous[index];
      return {
        item,
        exercise: exercises[index],
        previous: prev,
        nextWeight:
          kind && prev
            ? suggestNextWeight(
                kind,
                prev.sets,
                targetRepsFor(item.exerciseId, routines),
              )
            : null,
        sets: itemSets,
        personalRecords,
      };
    }),
  };
}

/**
 * 端末に残っている、このワークアウトより前に開始したワークアウトの完了済みセット（種目ごと）。
 * サーバーから取った自己ベストの現在値が古いとき（終えた直後で取り直す前・圏外で続けて記録したとき）に足す。
 */
async function loadEarlierSets(
  workout: LocalWorkout,
  exerciseIds: string[],
): Promise<Map<string, LocalSet[]>> {
  const targets = new Set(exerciseIds);
  const earlier = (await localDb.workouts.toArray())
    .filter((w) => w.id !== workout.id && w.startedAt < workout.startedAt)
    .map((w) => w.id);
  if (earlier.length === 0 || targets.size === 0) return new Map();
  const items = (
    await localDb.workoutExercises.where("workoutId").anyOf(earlier).toArray()
  ).filter((item) => targets.has(item.exerciseId));
  const exerciseOf = new Map(items.map((item) => [item.id, item.exerciseId]));
  const sets = await localDb.sets
    .where("workoutExerciseId")
    .anyOf([...exerciseOf.keys()])
    .toArray();
  const byExercise = new Map<string, LocalSet[]>();
  for (const set of sets) {
    if (set.completedAt === null) continue;
    const exerciseId = exerciseOf.get(set.workoutExerciseId)!;
    byExercise.set(exerciseId, [...(byExercise.get(exerciseId) ?? []), set]);
  }
  return byExercise;
}

/**
 * サーバーから取った自己ベストに、端末の前のワークアウトのセットを足す。
 * 最大値を取るだけなので、サーバー側に含まれているセットを重ねて足しても結果は変わらない。
 * どちらにも記録がなければ undefined（初めての記録）。
 */
function mergeBests(
  bests: PersonalBests | undefined,
  kind: ExerciseKind,
  sets: LocalSet[],
): PersonalBests | undefined {
  if (!bests && sets.length === 0) return undefined;
  return sets.reduce(
    (acc, set) => addSetToBests(acc, kind, set),
    bests ?? emptyBests(),
  );
}

/**
 * 端末のワークアウトを読み、変わるたびに読み直す。
 * 読み込み中は undefined、端末にないとき（ID がないときも）は null。
 */
export function useWorkout(
  id: string | null | undefined,
): WorkoutView | null | undefined {
  return useLiveQuery(async () => (id ? loadWorkout(id) : null), [id]);
}
