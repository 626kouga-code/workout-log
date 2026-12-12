import { after } from "next/server";
import { avatarCropSchema } from "@/lib/validation/profile";
import { getCurrentUser } from "@/server/auth/session";
import { errorResponse, errorResponseFrom, isSameOrigin } from "@/server/http";
import { assertImageSize } from "@/server/images/image-processing";
import { purgeStorageDeletions } from "@/server/storage/storage-deletions";
import { uploadAvatar } from "@/server/users/profile-service";

/**
 * アイコンのアップロード（F-71、docs/06_api.md）。multipart/form-data の `file` に画像、
 * `crop` に切り抜く範囲（JSON：{ x, y, size }、割合）。切り抜いて保存し、すぐ自分のアイコンにする。
 * プロフィール編集なので、メールアドレスが未確認でもできる。200 { avatarUrl }
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return errorResponse("FORBIDDEN");
  const user = await getCurrentUser();
  if (!user) return errorResponse("UNAUTHORIZED");

  try {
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

    const crop = avatarCropSchema.safeParse(parseJson(form.get("crop")));
    if (!crop.success) {
      return errorResponse(
        "VALIDATION_ERROR",
        "切り抜く範囲が正しくありません",
      );
    }

    const avatarUrl = await uploadAvatar(
      user.id,
      Buffer.from(await file.arrayBuffer()),
      crop.data,
    );
    // 退会で消し残した S3 のファイルを、ついでに消し直す（定期実行の仕組みがないため）
    after(() => purgeStorageDeletions());
    return Response.json({ avatarUrl });
  } catch (error) {
    return errorResponseFrom(error);
  }
}

function parseJson(value: FormDataEntryValue | null): unknown {
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** multipart の区切りやヘッダーの分として見込む大きさ */
const MULTIPART_OVERHEAD_BYTES = 16 * 1024;
