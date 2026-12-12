/**
 * アイコン画像の場所と、画面に書く URL（F-71）。
 * S3 のキーは `avatars/{ユーザーID}/{画像ID}.webp`。変えるたびに画像 ID が変わるので、
 * URL の `v` にその ID を入れておけば、ブラウザが古いアイコンを使い回すことはない。
 */

export function avatarKey(userId: string, imageId: string): string {
  return `avatars/${userId}/${imageId}.webp`;
}

/** 画面に書くアイコンの URL。アイコンが無ければ null（頭文字の丸を出す） */
export function avatarUrl(
  userId: string,
  key: string | null | undefined,
): string | null {
  if (!key) return null;
  const version = key.slice(key.lastIndexOf("/") + 1).replace(/\.webp$/, "");
  return `/api/avatars/${userId}?v=${encodeURIComponent(version)}`;
}
