import "server-only";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * 画像の保存先（S3。ローカル・CI は S3 互換の S3Mock。docs/07_tech-stack.md）。
 * バケットは非公開で、画面には署名付き URL（期限つきの URL）で見せる（docs/12）。
 */

/** 署名付き URL の有効期限（秒） */
export const SIGNED_URL_EXPIRES_SECONDS = 60 * 60;

let client: S3Client | undefined;

function getClient(): S3Client {
  if (client) return client;
  const region = process.env.S3_REGION;
  if (!region) throw new Error("S3_REGION が設定されていません（.env を確認）");
  const endpoint = process.env.S3_ENDPOINT;
  client = new S3Client({
    region,
    // ローカル・CI の S3Mock。本番（ECS）は指定せず、タスクロールの権限で AWS の S3 に繋ぐ
    ...(endpoint && {
      endpoint,
      // S3Mock はバケット名をホスト名ではなくパスで受け取る
      forcePathStyle: true,
      // S3Mock は認証情報を確かめないが、SDK は何か渡さないと動かない
      credentials: { accessKeyId: "local", secretAccessKey: "local" },
    }),
  });
  return client;
}

function bucket(): string {
  const name = process.env.S3_BUCKET;
  if (!name) throw new Error("S3_BUCKET が設定されていません（.env を確認）");
  return name;
}

export async function putObject(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await getClient().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

/**
 * まとめて消す（1 回 1000 件まで。S3 の制限）。
 * S3 は一部のファイルだけ消せなかったときも成功で返し、失敗を `Errors` に入れるので、そのときは例外にする
 * （無いファイルを消すのは成功扱い）。
 */
export async function deleteObjects(keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    const response = await getClient().send(
      new DeleteObjectsCommand({
        Bucket: bucket(),
        Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    if (response.Errors && response.Errors.length > 0) {
      throw new Error(
        `S3 のファイルを ${response.Errors.length} 件消せませんでした（最初: ${response.Errors[0].Key} ${response.Errors[0].Code}）`,
      );
    }
  }
}

/** 中身を取り出す（テストで、保存されたことを確かめるのに使う） */
export async function getObjectBytes(key: string): Promise<Buffer> {
  const response = await getClient().send(
    new GetObjectCommand({ Bucket: bucket(), Key: key }),
  );
  if (!response.Body) throw new Error(`中身がありません: ${key}`);
  return Buffer.from(await response.Body.transformToByteArray());
}

/** 画面で見せるための、期限つきの URL */
export async function getSignedObjectUrl(key: string): Promise<string> {
  return getSignedUrl(
    getClient(),
    new GetObjectCommand({ Bucket: bucket(), Key: key }),
    { expiresIn: SIGNED_URL_EXPIRES_SECONDS },
  );
}
