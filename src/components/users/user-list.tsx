import Link from "next/link";
import type { FollowListUser } from "@/server/users/follow-service";
import { Avatar } from "./avatar";

/**
 * ユーザーの一覧（フォロー・フォロワー一覧 S-41、ユーザー検索 S-43）。
 * 1 人ずつ、アイコン・表示名・@ユーザーID・自己紹介（1 行）を出し、押すとプロフィールへ。
 */
export function UserList({
  users,
  label,
}: {
  users: FollowListUser[];
  label: string;
}) {
  return (
    <ul aria-label={label} className="flex w-full flex-col gap-2">
      {users.map((user) => (
        <li key={user.id}>
          <Link
            href={`/users/${user.handle}`}
            className="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 hover:bg-neutral-50"
          >
            <Avatar user={user} size={44} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-bold">{user.displayName}</span>
              <span className="truncate text-sm text-neutral-500">
                @{user.handle}
              </span>
              {user.bio && <span className="truncate text-sm">{user.bio}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
