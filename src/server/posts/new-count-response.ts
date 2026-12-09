import "server-only";
import { isId } from "@/lib/id";
import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { countNewPosts, type TimelineScope } from "./timeline-service";

/**
 * 新着件数（F-57、docs/06_api.md）。表示中の先頭（?since=<投稿ID>）より新しい、自分以外の投稿の数。
 * 画面は 30 秒ごとに取りに来る。応答：{ count }。ホームはログインが必要
 */
export async function newCountResponse(
  request: Request,
  scope: TimelineScope,
): Promise<Response> {
  const user = await getCurrentUser();
  if (scope === "home" && !user) return errorResponse("UNAUTHORIZED");

  const since = new URL(request.url).searchParams.get("since");
  if (!since || !isId(since)) {
    return errorResponse("VALIDATION_ERROR", "since の形式が正しくありません");
  }
  try {
    const count = await countNewPosts(scope, user?.id ?? null, since);
    return Response.json({ count });
  } catch (error) {
    return errorResponseFrom(error);
  }
}
