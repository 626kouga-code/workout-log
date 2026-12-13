import { beforeEach, describe, expect, it } from "vitest";
import { getLocalSettings } from "@/client/settings/settings-store";
import type { OfflineData } from "@/server/workouts/offline-data";
import { clearLocalData } from "./local-db";
import { OFFLINE_DATA_URL, refreshOfflineData } from "./offline-data";

const data: OfflineData = {
  exercises: [],
  previousRecords: [],
  routines: [],
  personalRecords: [],
  settings: { keepScreenAwake: false },
};

describe("端末用データの取り直し（refreshOfflineData）", () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearLocalData();
  });

  it("設定も端末に保存する（圏外の記録画面で使う）", async () => {
    const ok = await refreshOfflineData(async (input) => {
      expect(input).toBe(OFFLINE_DATA_URL);
      return Response.json(data);
    });
    expect(ok).toBe(true);
    expect(getLocalSettings()).toEqual({ keepScreenAwake: false });
  });

  it("取れなかったら（圏外など）前の設定のまま", async () => {
    await refreshOfflineData(async () => Response.json(data));
    const ok = await refreshOfflineData(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(ok).toBe(false);
    expect(getLocalSettings()).toEqual({ keepScreenAwake: false });
  });

  it("ログアウト（clearLocalData）で設定の写しも消える", async () => {
    await refreshOfflineData(async () => Response.json(data));
    await clearLocalData();
    expect(getLocalSettings()).toEqual({ keepScreenAwake: true });
  });
});
