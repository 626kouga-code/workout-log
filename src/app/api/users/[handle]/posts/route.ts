import { isId } from "@/lib/id";
import { parsePageParams } from "@/lib/pagination";
import { HANDLE_PATTERN } from "@/lib/validation/auth";
import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { listUserPosts } from "@/server/posts/timeline-service";
import { findUserIdByHandle } from "@/server/users/profile-service";

/**
 * プロフィールの投稿一覧の続き（S-40、docs/06_api.md）。ログインしていなくても見られる。
 * クエリ：?cursor=<最後のid>&limit=20　応答：{ items, nextCursor }
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/users/[handle]/posts">,
) {
  const { handle } = await params;
  if (!HANDLE_PATTERN.test(handle)) return errorResponse("NOT_FOUND");
  const page = parsePageParams(new URL(request.url).searchParams);
  if (page.cursor !== null && !isId(page.cursor)) {
    return errorResponse(
      "VALIDATION_ERROR",
      "カーソルの形式が正しくありません",
    );
  }
  try {
    const ownerId = await findUserIdByHandle(handle);
    if (!ownerId) return errorResponse("NOT_FOUND");
    const user = await getCurrentUser();
    return Response.json(await listUserPosts(ownerId, page, user?.id ?? null));
  } catch (error) {
    return errorResponseFrom(error);
  }
}
