import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/id";
import { db } from "@/server/db";
import { getOfflineData } from "@/server/workouts/offline-data";
import { getSettings, updateSettings } from "./settings-service";

// MySQL（docker compose up -d）を使う結合テスト（S-44）

async function createUser(handle: string): Promise<string> {
  const id = newId();
  await db.user.create({
    data: {
      id,
      email: `${handle}@example.com`,
      passwordHash: "x",
      handle,
      displayName: `${handle}さん`,
    },
  });
  return id;
}

describe("設定（getSettings・updateSettings）", () => {
  it("既定では記録中に画面を消さない", async () => {
    const me = await createUser("taro");
    expect(await getSettings(me)).toEqual({ keepScreenAwake: true });
  });

  it("切り替えると保存され、ほかの人の設定は変わらない", async () => {
    const me = await createUser("taro");
    const other = await createUser("hanako");

    await updateSettings(me, { keepScreenAwake: false });
    expect(await getSettings(me)).toEqual({ keepScreenAwake: false });
    expect(await getSettings(other)).toEqual({ keepScreenAwake: true });

    await updateSettings(me, { keepScreenAwake: true });
    expect(await getSettings(me)).toEqual({ keepScreenAwake: true });
  });

  it("いないユーザーは NOT_FOUND", async () => {
    await expect(getSettings(newId())).rejects.toMatchObject(
      new AppError("NOT_FOUND"),
    );
  });

  it("端末用データ（offline-data）にも設定が入る（圏外の記録画面で使う）", async () => {
    const me = await createUser("taro");
    await updateSettings(me, { keepScreenAwake: false });
    expect((await getOfflineData(me)).settings).toEqual({
      keepScreenAwake: false,
    });
  });
});
