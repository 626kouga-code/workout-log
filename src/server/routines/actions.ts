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
import { routineSchema, type RoutineInput } from "@/lib/validation/routine";
import { requireUser } from "@/server/auth/session";
import { createRoutine, deleteRoutine, updateRoutine } from "./routine-service";

/**
 * メニューの作成・更新・削除（F-20）。
 * 本人のメニューだけを扱い（サービス関数の中で確かめる）、成功したら画面のデータを取り直す。
 */

/** 作ったメニューの ID を返す */
export async function createRoutineAction(
  input: RoutineInput,
): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const parsed = routineSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    const id = await createRoutine(user.id, parsed.data);
    refresh();
    return ok({ id });
  } catch (error) {
    return fromError(error);
  }
}

/** 名前と項目をまとめて置き換える */
export async function updateRoutineAction(
  routineId: string,
  input: RoutineInput,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!isId(routineId)) return fail("NOT_FOUND");
  const parsed = routineSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await updateRoutine(user.id, routineId, parsed.data);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}

export async function deleteRoutineAction(
  routineId: string,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!isId(routineId)) return fail("NOT_FOUND");
  try {
    await deleteRoutine(user.id, routineId);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}
