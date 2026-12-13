import { beforeEach, describe, expect, it } from "vitest";
import {
  clearLocalSettings,
  getLocalSettings,
  saveLocalSettings,
} from "./settings-store";

describe("端末の設定の写し（settings-store）", () => {
  beforeEach(() => localStorage.clear());

  it("まだ保存していなければ、画面を消さない（DB の既定値と同じ）", () => {
    expect(getLocalSettings()).toEqual({ keepScreenAwake: true });
  });

  it("保存した値を読める", () => {
    saveLocalSettings({ keepScreenAwake: false });
    expect(getLocalSettings()).toEqual({ keepScreenAwake: false });
  });

  it("消すと既定値に戻る（ログアウト時）", () => {
    saveLocalSettings({ keepScreenAwake: false });
    clearLocalSettings();
    expect(getLocalSettings()).toEqual({ keepScreenAwake: true });
  });

  it("壊れた値が入っていたら既定値を使う", () => {
    localStorage.setItem("workout-log:settings", "{oops");
    expect(getLocalSettings()).toEqual({ keepScreenAwake: true });
    localStorage.setItem(
      "workout-log:settings",
      JSON.stringify({ keepScreenAwake: "no" }),
    );
    expect(getLocalSettings()).toEqual({ keepScreenAwake: true });
  });
});
