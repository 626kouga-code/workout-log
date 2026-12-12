/**
 * ユーザーのアイコン（丸）。画像が無ければ、表示名の頭文字を出す。
 * 名前がすぐ隣にある場所では読み上げを省く（alt を空にする）。プロフィールの大きいアイコンでは alt を渡す。
 */
export function Avatar({
  user,
  size = 40,
  alt = "",
}: {
  user: { displayName: string; avatarUrl: string | null };
  size?: number;
  alt?: string;
}) {
  const style = { width: size, height: size };
  if (user.avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- 署名付き URL へ転送する画像は next/image の最適化を通さない
      <img
        src={user.avatarUrl}
        alt={alt}
        width={size}
        height={size}
        loading="lazy"
        style={style}
        className="shrink-0 rounded-full bg-neutral-100 object-cover"
      />
    );
  }
  const initial = Array.from(user.displayName.trim())[0] ?? "?";
  return (
    <span
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      style={{ ...style, fontSize: size * 0.45 }}
      className="flex shrink-0 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700"
    >
      {initial}
    </span>
  );
}
