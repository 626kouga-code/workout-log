import { describe, expect, it } from "vitest";
import {
  adjustTimer,
  createTimer,
  formatTimer,
  isFinished,
  remainingSeconds,
} from "./timer";

const T0 = Date.parse("2026-11-29T10:00:00.000Z");
const at = (seconds: number) => T0 + seconds * 1000;

describe("残り時間", () => {
  const timer = createTimer(90, "ベンチプレス", T0);

  it("開始時刻を基準に計算する（途中の処理が止まっていてもずれない）", () => {
    expect(remainingSeconds(timer, T0)).toBe(90);
    expect(remainingSeconds(timer, at(0.2))).toBe(90);
    expect(remainingSeconds(timer, at(30))).toBe(60);
    expect(remainingSeconds(timer, at(89.5))).toBe(1);
  });

  it("始めた時刻より前の「今」で計算しても、全体の秒数を超えない（画面の時刻が古いまま描かれたとき）", () => {
    expect(remainingSeconds(timer, at(-5))).toBe(90);
  });

  it("時間が来たら 0 で、終わったことになる", () => {
    expect(isFinished(timer, at(89.9))).toBe(false);
    expect(remainingSeconds(timer, at(90))).toBe(0);
    expect(isFinished(timer, at(90))).toBe(true);
    expect(remainingSeconds(timer, at(600))).toBe(0);
  });
});

describe("±15 秒", () => {
  it("残り時間を増やす・減らす", () => {
    const timer = createTimer(90, "", T0);
    const plus = adjustTimer(timer, 15, at(10));
    expect(remainingSeconds(plus, at(10))).toBe(95);
    expect(plus.totalSeconds).toBe(105);
    const minus = adjustTimer(timer, -15, at(10));
    expect(remainingSeconds(minus, at(10))).toBe(65);
  });

  it("減らしても 0 秒より下にはならない（その場で終わる）", () => {
    const timer = createTimer(90, "", T0);
    const minus = adjustTimer(timer, -15, at(80));
    expect(remainingSeconds(minus, at(80))).toBe(0);
    expect(isFinished(minus, at(80))).toBe(true);
  });

  it("終わったあとに +15 秒すると、今から 15 秒になり、もう一度知らせる", () => {
    const timer = { ...createTimer(30, "", T0), notified: true };
    const plus = adjustTimer(timer, 15, at(100));
    expect(remainingSeconds(plus, at(100))).toBe(15);
    expect(plus.notified).toBe(false);
  });
});

describe("formatTimer", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [90, "1:30"],
    [600, "10:00"],
  ])("%i 秒 → %s", (seconds, text) => {
    expect(formatTimer(seconds)).toBe(text);
  });
});
