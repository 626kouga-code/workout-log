import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearTimer, getTimer } from "@/client/timer/timer-store";
import {
  addExercise,
  finishWorkout,
  startWorkout,
} from "@/client/workouts/actions";
import { localDb } from "@/client/workouts/local-db";
import { OFFLINE_DATA_URL } from "@/client/workouts/offline-data";
import { flushOutbox } from "@/client/workouts/outbox";
import {
  acceptingFetcher,
  BENCH,
  clearLocalDb,
} from "@/client/workouts/test-helpers";
import type { ChangeInput } from "@/lib/validation/workout-sync";
import type { PreviousRecord } from "@/server/workouts/offline-data";
import type { ExerciseBests } from "@/server/workouts/personal-records";
import { WorkoutRecorder } from "./workout-recorder";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));
// 種目の追加はサーバーの処理なので、このテストでは使わない
vi.mock("@/server/exercises/actions", () => ({
  createExerciseAction: vi.fn(),
}));

const USER_ID = "0190a000-0000-7000-8000-0000000000aa";

const previous: PreviousRecord = {
  exerciseId: BENCH.id,
  performedOn: "2026-11-20",
  restSeconds: 90,
  sets: [
    {
      weightKg: 60,
      reps: 10,
      durationSeconds: null,
      distanceM: null,
      completed: true,
    },
    {
      weightKg: 62.5,
      reps: 8,
      durationSeconds: null,
      distanceM: null,
      completed: true,
    },
  ],
};

beforeEach(async () => {
  await clearLocalDb();
  clearTimer();
  // サーバーの代わり：種目と前回の記録を返し、送られた変更はすべて受け付ける
  const sync = acceptingFetcher();
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) =>
    input === OFFLINE_DATA_URL
      ? Response.json({
          exercises: [BENCH],
          previousRecords: [previous],
          routines: [],
          personalRecords: [],
          settings: { keepScreenAwake: true },
        })
      : sync(input, init),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** ベンチプレスを追加したワークアウトを開く */
async function openRecorder() {
  await localDb.exercises.put(BENCH);
  await localDb.previousRecords.put(previous);
  const workout = await startWorkout();
  await addExercise(workout.id, BENCH);
  render(<WorkoutRecorder userId={USER_ID} />);
  return within(await screen.findByRole("region", { name: "ベンチプレス" }));
}

const input = (
  card: ReturnType<typeof within>,
  number: number,
  label: string,
) => card.getByRole("textbox", { name: `${number}セット目の${label}` });

describe("記録画面", () => {
  it("前回の記録が初期値に入り、前回の内容も表示する", async () => {
    const card = await openRecorder();
    expect(input(card, 1, "重量（kg）")).toHaveValue("60");
    expect(input(card, 1, "回数")).toHaveValue("10");
    expect(input(card, 2, "重量（kg）")).toHaveValue("62.5");
    expect(input(card, 2, "回数")).toHaveValue("8");
    expect(
      card.getByText("前回（11/20）：60kg×10、62.5kg×8"),
    ).toBeInTheDocument();
  });

  it("前回のセットをすべて完了していれば、次の目安として +2.5kg を出す（F-36）", async () => {
    const card = await openRecorder();
    expect(await card.findByText(/^次の目安：/)).toHaveTextContent(
      "次の目安：65kg（前回の目標を達成。+2.5kg）",
    );
  });

  it("「セットを追加」で直前のセットを複製する", async () => {
    const card = await openRecorder();
    fireEvent.click(card.getByRole("button", { name: "セットを追加" }));
    await waitFor(() => {
      expect(input(card, 3, "重量（kg）")).toHaveValue("62.5");
    });
    expect(input(card, 3, "回数")).toHaveValue("8");
    expect(
      card.getByRole("button", { name: "3セット目を完了" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("±2.5kg ボタンで重量を変える", async () => {
    const card = await openRecorder();
    fireEvent.click(
      card.getByRole("button", { name: "1セット目の重量を2.5kg増やす" }),
    );
    await waitFor(() => {
      expect(input(card, 1, "重量（kg）")).toHaveValue("62.5");
    });
    fireEvent.click(
      card.getByRole("button", { name: "2セット目の重量を2.5kg減らす" }),
    );
    await waitFor(() => {
      expect(input(card, 2, "重量（kg）")).toHaveValue("60");
    });
  });

  it("入力欄を離れると、値を整えて保存する", async () => {
    const card = await openRecorder();
    const weight = input(card, 1, "重量（kg）");
    fireEvent.change(weight, { target: { value: "70.1" } });
    fireEvent.blur(weight);
    expect(weight).toHaveValue("70");
    await waitFor(async () => {
      const sets = await localDb.sets.toArray();
      expect(sets.find((set) => set.sortOrder === 0)?.weightKg).toBe(70);
    });
  });

  it("完了にでき、必要な項目が空なら理由を出す", async () => {
    const card = await openRecorder();
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    await waitFor(() => {
      expect(
        card.getByRole("button", { name: "1セット目を完了" }),
      ).toHaveAttribute("aria-pressed", "true");
    });

    const reps = input(card, 2, "回数");
    fireEvent.change(reps, { target: { value: "" } });
    fireEvent.blur(reps);
    await waitFor(() => {
      expect(input(card, 2, "回数")).toHaveValue("");
    });
    fireEvent.click(card.getByRole("button", { name: "2セット目を完了" }));
    expect(await card.findByRole("alert")).toHaveTextContent(
      "完了にするには回数を入れてください",
    );
  });

  it("セットを完了にすると、その種目の休憩秒数で休憩タイマーが始まる", async () => {
    const card = await openRecorder();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));

    const timer = await screen.findByRole("timer", { name: "休憩タイマー" });
    expect(timer).toHaveTextContent("休憩（ベンチプレス）");
    // 表示までに 1 秒を過ぎることがあるので、秒数はタイマーの設定で確かめる
    expect(timer).toHaveTextContent(/1:(30|29|28)/);
    expect(getTimer()?.totalSeconds).toBe(90);

    // 完了を取り消しても、タイマーは始め直さない
    fireEvent.click(screen.getByRole("button", { name: "スキップ" }));
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    await waitFor(() => {
      expect(
        card.getByRole("button", { name: "1セット目を完了" }),
      ).toHaveAttribute("aria-pressed", "false");
    });
    expect(getTimer()).toBeNull();
  });

  it("完了にできなかったときは、タイマーを始めない", async () => {
    const card = await openRecorder();
    const reps = input(card, 1, "回数");
    fireEvent.change(reps, { target: { value: "" } });
    fireEvent.blur(reps);
    await waitFor(() => {
      expect(input(card, 1, "回数")).toHaveValue("");
    });
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    await card.findByRole("alert");
    expect(getTimer()).toBeNull();
  });

  it("操作したら送信待ちをサーバーへ送る", async () => {
    await openRecorder();
    await waitFor(async () => {
      expect(await localDb.outbox.count()).toBe(0);
    });
  });
});

describe("PR バッジ（F-33）", () => {
  /** 前のワークアウトまでの自己ベスト：57.5kg、1RM 70kg、60kg で 8 回 */
  const bests: ExerciseBests = {
    exerciseId: BENCH.id,
    kind: "WEIGHT",
    bests: {
      maxWeightKg: 57.5,
      estimated1rm: 70,
      repsByWeight: { "60": 8 },
      durationByWeight: {},
    },
  };

  const badge = (card: ReturnType<typeof within>) =>
    card.queryByRole("img", { name: /^自己ベスト更新/ });

  it("圏外でも、端末の自己ベストと比べて種類付きのバッジを出す（完了を取り消すと消える）", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    await localDb.personalBests.put(bests);
    const card = await openRecorder();
    expect(badge(card)).not.toBeInTheDocument();

    // 1 セット目は 60kg×10：最大重量・1RM・60kg での回数を更新
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    expect(
      await card.findByRole("img", {
        name: "自己ベスト更新（最大重量・1RM・回数）",
      }),
    ).toHaveTextContent("PR");

    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    await waitFor(() => {
      expect(badge(card)).not.toBeInTheDocument();
    });
  });

  it("保存した自己ベストが古くても、端末に残っている前のワークアウトと比べる（圏外で続けて記録したとき）", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    // 前のワークアウト：ベンチプレス 60kg×10 を完了して終えた（サーバーの自己ベストはまだ空）
    await localDb.exercises.put(BENCH);
    const before = await startWorkout(new Date(Date.now() - 60 * 60 * 1000));
    const beforeItem = await addExercise(before.id, BENCH);
    const [first] = await localDb.sets
      .where("workoutExerciseId")
      .equals(beforeItem.id)
      .sortBy("sortOrder");
    await localDb.sets.update(first.id, {
      weightKg: 55,
      reps: 10,
      completedAt: "2026-11-30T09:00:00.000Z",
    });
    await finishWorkout(before.id);

    const card = await openRecorder();
    // 60kg×10 は、前の 55kg×10 より重い
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    expect(
      await card.findByRole("img", {
        name: "自己ベスト更新（最大重量・1RM）",
      }),
    ).toBeInTheDocument();
  });

  it("その種目の自己ベストがなければ（初めての記録）バッジを出さない", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const card = await openRecorder();
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    await waitFor(() => {
      expect(
        card.getByRole("button", { name: "1セット目を完了" }),
      ).toHaveAttribute("aria-pressed", "true");
    });
    expect(badge(card)).not.toBeInTheDocument();
  });

  it("送ったあとは、サーバーの判定で表示を直す", async () => {
    // 圏外の間は端末の判定で出し、通信が戻って送ると、サーバーは「更新なし」と答える
    // （ほかの端末でもっと重い記録がある など）
    let online = false;
    const sync = acceptingFetcher();
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      if (!online) throw new TypeError("Failed to fetch");
      return input === OFFLINE_DATA_URL
        ? Response.json({
            exercises: [BENCH],
            previousRecords: [previous],
            routines: [],
            personalRecords: [bests],
            settings: { keepScreenAwake: true },
          })
        : sync(input, init);
    });
    await localDb.personalBests.put(bests);
    const card = await openRecorder();
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    expect(
      await card.findByRole("img", { name: /^自己ベスト更新/ }),
    ).toBeInTheDocument();

    online = true;
    await flushOutbox();
    await waitFor(() => {
      expect(badge(card)).not.toBeInTheDocument();
    });
  });

  it("サーバーが更新と判定したら、その種類でバッジを出す", async () => {
    const sync = acceptingFetcher();
    vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
      if (input === OFFLINE_DATA_URL) {
        return Response.json({
          exercises: [BENCH],
          previousRecords: [previous],
          routines: [],
          personalRecords: [],
          settings: { keepScreenAwake: true },
        });
      }
      // 完了したセットの upsert を「最大重量の更新」と答える
      const { changes } = JSON.parse(String(init?.body)) as {
        changes: ChangeInput[];
      };
      const response = await (await sync(input, init)).json();
      return Response.json({
        ...response,
        personalRecords: changes
          .filter(
            (c) =>
              c.entity === "set" &&
              c.op === "upsert" &&
              c.data.completedAt !== null,
          )
          .map((c) => ({
            setId: c.id,
            workoutExerciseId: "",
            exerciseId: BENCH.id,
            types: ["maxWeight"],
          })),
      });
    });
    const card = await openRecorder();
    fireEvent.click(card.getByRole("button", { name: "1セット目を完了" }));
    expect(
      await card.findByRole("img", { name: "自己ベスト更新（最大重量）" }),
    ).toBeInTheDocument();
  });
});
