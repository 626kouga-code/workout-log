import { isId } from "@/lib/id";
import { parsePageParams } from "@/lib/pagination";
import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { listExploreTimeline } from "@/server/posts/timeline-service";

/**
 * 全体タイムラインの続き（F-56、docs/06_api.md）。全ユーザーの投稿。ログインしていなくても見られる。
 * クエリ：?cursor=<最後のid>&limit=20　応答：{ items, nextCursor }
 */
export async function GET(request: Request) {
  const page = parsePageParams(new URL(request.url).searchParams);
  if (page.cursor !== null && !isId(page.cursor)) {
    return errorResponse(
      "VALIDATION_ERROR",
      "カーソルの形式が正しくありません",
    );
  }
  try {
    const user = await getCurrentUser();
    return Response.json(await listExploreTimeline(page, user?.id ?? null));
  } catch (error) {
    return errorResponseFrom(error);
  }
}
