import { isId } from "@/lib/id";
import { parsePageParams } from "@/lib/pagination";
import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { listHomeTimeline } from "@/server/posts/timeline-service";

/**
 * ホームタイムラインの続き（F-55、docs/06_api.md）。自分とフォロー中のユーザーの投稿。ログインが必要。
 * クエリ：?cursor=<最後のid>&limit=20　応答：{ items, nextCursor }
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return errorResponse("UNAUTHORIZED");

  const page = parsePageParams(new URL(request.url).searchParams);
  if (page.cursor !== null && !isId(page.cursor)) {
    return errorResponse(
      "VALIDATION_ERROR",
      "カーソルの形式が正しくありません",
    );
  }
  try {
    return Response.json(await listHomeTimeline(user.id, page));
  } catch (error) {
    return errorResponseFrom(error);
  }
}
