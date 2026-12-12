import Link from "next/link";
import { Avatar } from "./avatar";

/** 投稿者の表示（アイコン・表示名・@ユーザーID）。押すとその人のプロフィールへ */
export function AuthorLink({
  author,
  nameId,
  avatarSize = 36,
}: {
  author: { handle: string; displayName: string; avatarUrl: string | null };
  /** 表示名の要素の id（投稿の aria-labelledby に使う） */
  nameId?: string;
  avatarSize?: number;
}) {
  return (
    <Link
      href={`/users/${author.handle}`}
      className="flex min-w-0 items-center gap-2 hover:underline"
    >
      <Avatar user={author} size={avatarSize} />
      <span id={nameId} className="truncate font-bold">
        {author.displayName}
      </span>
      <span className="truncate text-sm text-neutral-500">
        @{author.handle}
      </span>
    </Link>
  );
}
