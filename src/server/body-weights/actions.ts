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
  bodyWeightSchema,
  targetWeightSchema,
  type BodyWeightInput,
  type TargetWeightInput,
} from "@/lib/validation/body-weight";
import { requireUser } from "@/server/auth/session";
import {
  deleteBodyWeight,
  updateTargetWeight,
  upsertBodyWeight,
} from "./body-weight-service";

/**
 * 体重の記録・削除と目標体重の設定（F-40, F-42）。
 * どれもログイン中のユーザー本人のデータだけを扱い、成功したら画面のデータを取り直す（refresh）。
 */

export async function upsertBodyWeightAction(
  input: BodyWeightInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = bodyWeightSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await upsertBodyWeight(user.id, parsed.data);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}

export async function deleteBodyWeightAction(
  bodyWeightId: string,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!isId(bodyWeightId)) return fail("NOT_FOUND");
  try {
    await deleteBodyWeight(user.id, bodyWeightId);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}

export async function updateTargetWeightAction(
  input: TargetWeightInput,
): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = targetWeightSchema.safeParse(input);
  if (!parsed.success) return fromZodError(parsed.error);
  try {
    await updateTargetWeight(user.id, parsed.data.targetWeightKg);
    refresh();
    return ok();
  } catch (error) {
    return fromError(error);
  }
}
