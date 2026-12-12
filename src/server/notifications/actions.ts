"use server";

import { fail, fromError, ok, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/server/auth/session";
import { markAllRead } from "./notification-service";

/** 通知一覧（S-30）を開いたときに、未読をまとめて既読にする（F-81）。既読にした数を返す */
export async function markNotificationsReadAction(): Promise<
  ActionResult<{ count: number }>
> {
  const user = await getCurrentUser();
  if (!user) return fail("UNAUTHORIZED");
  try {
    return ok({ count: await markAllRead(user) });
  } catch (error) {
    return fromError(error);
  }
}
