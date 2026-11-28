import { isId } from "@/lib/id";
import { parsePageParams } from "@/lib/pagination";
import { historyFilterSchema } from "@/lib/validation/workout-history";
import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { listWorkoutHistory } from "@/server/workouts/history-service";

/**
 * 履歴リストの続き（F-15、docs/06_api.md「記録」）。本人のものだけを返す。
 * クエリ：?cursor=<最後のid>&limit=20&exerciseId=&bodyPart=
 * 応答：{ items, nextCursor }
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return errorResponse("UNAUTHORIZED");

  const searchParams = new URL(request.url).searchParams;
  const parsed = historyFilterSchema.safeParse({
    exerciseId: searchParams.get("exerciseId") ?? undefined,
    bodyPart: searchParams.get("bodyPart") ?? undefined,
  });
  if (!parsed.success) {
    return errorResponse(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? undefined,
    );
  }

  const page = parsePageParams(searchParams);
  if (page.cursor !== null && !isId(page.cursor)) {
    return errorResponse(
      "VALIDATION_ERROR",
      "カーソルの形式が正しくありません",
    );
  }

  try {
    return Response.json(await listWorkoutHistory(user.id, page, parsed.data));
  } catch (error) {
    return errorResponseFrom(error);
  }
}
