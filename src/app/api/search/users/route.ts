import { isId } from "@/lib/id";
import { parsePageParams } from "@/lib/pagination";
import { searchQuerySchema } from "@/lib/validation/search";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { searchUsers } from "@/server/users/search-service";

/**
 * ユーザー検索（F-74、docs/06_api.md）。ログインしていなくても使える。
 * クエリ：?q=<検索語>&cursor=<最後のid>&limit=20　応答：{ items, nextCursor }
 * 検索語が空なら 0 件（まだ何も検索していない）。
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = searchQuerySchema.safeParse(params.get("q") ?? "");
  if (!query.success) {
    return errorResponse("VALIDATION_ERROR", query.error.issues[0]?.message);
  }
  const page = parsePageParams(params);
  if (page.cursor !== null && !isId(page.cursor)) {
    return errorResponse(
      "VALIDATION_ERROR",
      "カーソルの形式が正しくありません",
    );
  }
  try {
    return Response.json(
      await searchUsers(query.data, page.cursor, page.limit),
    );
  } catch (error) {
    return errorResponseFrom(error);
  }
}
