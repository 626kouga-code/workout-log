import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom } from "@/server/http";
import { countUnread } from "@/server/notifications/notification-service";

/**
 * 未読の通知の数（F-81、docs/06_api.md）。ナビのバッジが 60 秒ごとに取る。
 * ログインが必要（未ログインなら 401 で、画面は取るのをやめる）。メールアドレスが未確認なら 0。
 * 応答：{ count }
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return errorResponse("UNAUTHORIZED");
  try {
    return Response.json(
      { count: await countUnread(user) },
      // 毎回数え直す（ブラウザ・途中の経路に古い数を使い回させない）
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponseFrom(error);
  }
}
