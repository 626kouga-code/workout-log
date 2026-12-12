import { describe, expect, it } from "vitest";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { searchUsers } from "./search-service";

// MySQL を使う結合テスト（F-74）

/** 登録する。ID（UUIDv7）は作った順に大きくなるので、後に作った人ほど「新しい」 */
async function createUser(handle: string, displayName = `${handle}さん`) {
  await db.user.create({
    data: {
      id: newId(),
      email: `${handle}@example.com`,
      passwordHash: "x",
      handle,
      displayName,
    },
  });
}

const handles = async (query: string, cursor: string | null = null) =>
  (await searchUsers(query, cursor)).items.map((user) => user.handle);

describe("ユーザー検索（F-74）", () => {
  it("ユーザーID・表示名の部分一致で、大文字小文字を区別しない", async () => {
    await createUser("TaroYamada", "山田");
    await createUser("hanako", "Taro Fan");
    await createUser("jiro", "次郎");

    expect(await handles("taro")).toEqual(["hanako", "TaroYamada"]);
    expect(await handles("TARO")).toEqual(["hanako", "TaroYamada"]);
    expect(await handles("yamad")).toEqual(["TaroYamada"]);
    expect(await handles("山田")).toEqual(["TaroYamada"]);
    expect(await handles("nobody")).toEqual([]);
  });

  it("ユーザーID が完全に一致する人を先頭に、あとは登録の新しい順", async () => {
    await createUser("taro");
    await createUser("taro_2");
    await createUser("big_taro");

    expect(await handles("taro")).toEqual(["taro", "big_taro", "taro_2"]);
    // 完全一致も大文字小文字を区別しない
    expect(await handles("TARO")).toEqual(["taro", "big_taro", "taro_2"]);
  });

  it("「_」「%」「\\」は文字として扱う（何にでも一致する記号にしない）", async () => {
    await createUser("ab_cd");
    await createUser("abxcd");
    await createUser("plain", "100%本気");
    await createUser("other", "100点");

    await createUser("slash", "a\\b");

    expect(await handles("b_c")).toEqual(["ab_cd"]);
    expect(await handles("0%")).toEqual(["plain"]);
    expect(await handles("\\")).toEqual(["slash"]);
  });

  it("20 件ずつ、カーソルで重複・欠落なく続きを取れる（完全一致の人は 1 ページ目だけ）", async () => {
    await createUser("fit");
    for (let i = 0; i < 24; i++) await createUser(`fit_${i}`);

    const first = await searchUsers("fit", null);
    expect(first.items).toHaveLength(21);
    expect(first.items[0].handle).toBe("fit");
    const second = await searchUsers("fit", first.nextCursor);
    expect(second.nextCursor).toBeNull();

    const all = [...first.items, ...second.items].map((user) => user.handle);
    expect(all).toHaveLength(25);
    expect(new Set(all).size).toBe(25);
  });

  it("空の検索語なら 0 件", async () => {
    await createUser("taro");
    expect(await searchUsers("", null)).toEqual({
      items: [],
      nextCursor: null,
    });
  });
});
