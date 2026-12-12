import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { PAGE_SIZE, toPage, type Page } from "@/lib/pagination";
import { db } from "@/server/db";
import type { FollowListUser } from "./follow-service";
import { toUserSummary, USER_SUMMARY_SELECT } from "./profile-service";

/**
 * ユーザー検索（F-74）。ユーザーID と表示名の部分一致（LIKE '%語%'）。誰でも（未ログインでも）使える。
 * 大文字小文字は区別しない（users の照合順序 utf8mb4_unicode_ci による）。
 * 並び順：ユーザーID が検索語と完全に一致する人を 1 ページ目の先頭に置き、残りは登録の新しい順（ID の降順）。
 * 20 件ずつ。カーソルは最後の人の ID（完全一致の人は残りから除くので、カーソルに関わらない）。
 */

const select = { ...USER_SUMMARY_SELECT, bio: true } as const;

type Row = Prisma.UserGetPayload<{ select: typeof select }>;

const toItem = (row: Row): FollowListUser => ({
  ...toUserSummary(row),
  bio: row.bio,
});

/** LIKE の記号（\ % _）を、ただの文字として一致させる（MySQL の既定のエスケープ文字は \） */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export async function searchUsers(
  query: string,
  cursor: string | null,
  limit = PAGE_SIZE,
): Promise<Page<FollowListUser>> {
  if (query === "") return { items: [], nextCursor: null };

  // 1 ページ目だけ、ユーザーID が完全に一致する人を先頭に
  const exact =
    cursor === null
      ? await db.user.findUnique({ where: { handle: query }, select })
      : null;

  // Prisma の contains は % と _ をそのまま LIKE に渡すので、文字として扱うようエスケープする
  const pattern = escapeLike(query);
  const rows = await db.user.findMany({
    where: {
      OR: [
        { handle: { contains: pattern } },
        { displayName: { contains: pattern } },
      ],
      // 完全一致の人は先頭に別に置くので、どのページでも残りからは除く
      handle: { not: query },
      ...(cursor && { id: { lt: cursor } }),
    },
    orderBy: { id: "desc" },
    take: limit + 1,
    select,
  });
  const page = toPage(rows, limit, (row) => row.id);
  return {
    items: [...(exact ? [exact] : []), ...page.items].map(toItem),
    nextCursor: page.nextCursor,
  };
}
