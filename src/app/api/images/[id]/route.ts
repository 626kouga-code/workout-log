import { isId } from "@/lib/id";
import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { getPostImageUrl } from "@/server/images/post-image-service";

/**
 * 投稿画像を表示する（docs/06_api.md）。`/api/images/{画像ID}?size=thumb|display`（既定は display）。
 * 画面には変わらないこの URL を書き、開かれたときに期限つきの S3 の URL（署名付き URL）へ転送する。
 * 画面を開きっぱなしにしても、URL の期限切れで表示が壊れない。
 * 投稿済みの画像は未ログインでも見られる（投稿詳細・全体タイムラインがログイン不要なので）。投稿前の画像は本人だけ。
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/images/[id]">,
) {
  const user = await getCurrentUser();
  const { id } = await params;
  if (!isId(id)) return errorResponse("NOT_FOUND");
  const size =
    new URL(request.url).searchParams.get("size") === "thumb"
      ? "thumb"
      : "display";

  try {
    const url = await getPostImageUrl(user?.id ?? null, id, size);
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        // 署名付き URL の期限（1 時間）より十分短い間だけ、同じ転送先を使い回してよい
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    return errorResponseFrom(error);
  }
}
