import { isId } from "@/lib/id";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { getAvatarSignedUrl } from "@/server/users/profile-service";

/**
 * アイコンを表示する（F-70）。`/api/avatars/{ユーザーID}?v={画像ID}`。誰でも（未ログインでも）見られる。
 * 期限つきの S3 の URL（署名付き URL）へ転送する（投稿画像の /api/images/[id] と同じ）。
 * アイコンを変えると `v` が変わるので、古い転送先が使い回されることはない。
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/avatars/[userId]">,
) {
  const { userId } = await params;
  if (!isId(userId)) return errorResponse("NOT_FOUND");
  try {
    const url = await getAvatarSignedUrl(userId);
    return new Response(null, {
      status: 302,
      headers: {
        Location: url,
        // 署名付き URL の期限（1 時間）より十分短い間だけ、同じ転送先を使い回してよい
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch (error) {
    return errorResponseFrom(error);
  }
}
