import { after } from "next/server";
import { assertEmailVerified } from "@/server/auth/email-verification";
import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom, isSameOrigin } from "@/server/http";
import { assertImageSize } from "@/server/images/image-processing";
import {
  purgeUnusedPostImages,
  uploadPostImage,
} from "@/server/images/post-image-service";
import { purgeStorageDeletions } from "@/server/storage/storage-deletions";

/**
 * 投稿画像のアップロード（F-51、docs/06_api.md）。multipart/form-data の `file` に 1 枚。
 * 検証・変換して S3 に保存し、一時的な画像 ID を返す（201 { id, width, height }）。
 * 投稿の作成（#22）でその ID を指定する。24 時間たっても使われなければ消す。
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return errorResponse("FORBIDDEN");
  const user = await getCurrentUser();
  if (!user) return errorResponse("UNAUTHORIZED");

  try {
    // SNS の操作なので、メールアドレスの確認が済んでいること（F-02）
    assertEmailVerified(user);

    // 本文を読む前に、大きさだけで断れるものは断る（multipart の区切りの分だけ少し大きい）
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 0) assertImageSize(length - MULTIPART_OVERHEAD_BYTES);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return errorResponse("VALIDATION_ERROR", "画像を選んでください");
    }
    const file = form.get("file");
    // FormData の値はファイルか文字列（instanceof File は実行環境ごとに File が別物になりうるので使わない）
    if (file === null || typeof file === "string" || file.size === 0) {
      return errorResponse("VALIDATION_ERROR", "画像を選んでください");
    }
    assertImageSize(file.size);

    const image = await uploadPostImage(
      user.id,
      Buffer.from(await file.arrayBuffer()),
    );
    // 使われなかった古い画像の掃除は、応答を返したあとに（定期実行の仕組みがないため、ついでに）
    // 退会で消し残した S3 のファイルも、ついでに消し直す
    after(async () => {
      await purgeUnusedPostImages();
      await purgeStorageDeletions();
    });
    return Response.json(image, { status: 201 });
  } catch (error) {
    return errorResponseFrom(error);
  }
}

/** multipart の区切りやヘッダーの分として見込む大きさ */
const MULTIPART_OVERHEAD_BYTES = 16 * 1024;
