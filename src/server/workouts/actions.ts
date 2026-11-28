"use server";

import { refresh } from "next/cache";
import {
  fail,
  fromError,
  fromZodError,
  ok,
  type ActionResult,
} from "@/lib/action-result";
import { isId } from "@/lib/id";
import {
  workoutEditSchema,
  type WorkoutEditInput,
} from "@/lib/validation/workout-edit";
import { requireUser } from "@/server/auth/session";
import { deleteWorkout, updateWorkout } from "./edit-service";

/**
 * 終了済みのワークアウトの編集・削除（F-14）。
 * 本人の終了済みのものだけを扱い（サービス関数の中で確かめる）、成功したら画面のデータを取り直す。
 * 記録中の操作は圏外でも使えるよう、ここではなく同期（/api/workouts/sync）で扱う。
 */

export async function updateWorkoutAction(
  workoutId: string,
  input: WorkoutEditInput,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!isId(workoutId)) return fail("NOT_FOUND");
  const parsed = workoutEditSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await updateWorkout(user.id, workoutId, parsed.data);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}

export async function deleteWorkoutAction(
  workoutId: string,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!isId(workoutId)) return fail("NOT_FOUND");
  try {
    await deleteWorkout(user.id, workoutId);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}
