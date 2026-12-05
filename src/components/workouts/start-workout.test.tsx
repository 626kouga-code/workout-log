import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { startWorkout } from "@/client/workouts/actions";
import { localDb } from "@/client/workouts/local-db";
import { BENCH, clearLocalDb } from "@/client/workouts/test-helpers";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
// サーバーとの通信は、このテストでは行わない
vi.mock("@/client/workouts/use-auto-sync", () => ({ useAutoSync: vi.fn() }));
vi.mock("@/client/workouts/outbox", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/client/workouts/outbox")>()),
  flushOutbox: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/client/offline-cache", () => ({
  warmOfflinePages: vi.fn().mockResolvedValue(undefined),
}));

const { StartWorkout } = await import("./start-workout");

const CHEST_DAY = {
  id: "0190a000-0000-7000-8000-0000000000aa",
  name: "胸の日",
  items: [
    {
      exercise: BENCH,
      targetSets: 3,
      targetReps: 10,
      targetWeightKg: 60,
      restSeconds: 90,
    },
  ],
};

beforeEach(async () => {
  push.mockReset();
  await clearLocalDb();
});

describe("記録トップの「メニューから開始」", () => {
  it("端末のメニューを並べ、押すとそのメニューで始めて記録画面へ移る", async () => {
    await localDb.routines.put(CHEST_DAY);
    render(<StartWorkout userId="u1" untrained={[]} />);

    fireEvent.click(
      await screen.findByRole("button", { name: "胸の日を開始" }),
    );

    await vi.waitFor(() =>
      expect(push).toHaveBeenCalledWith("/workouts/current"),
    );
    const [workout] = await localDb.workouts.toArray();
    expect(
      await localDb.workoutExercises
        .where("workoutId")
        .equals(workout.id)
        .count(),
    ).toBe(1);
    expect(await localDb.sets.count()).toBe(3);
  });

  it("メニューがなければ、作る画面へのリンクを出す", async () => {
    render(<StartWorkout userId="u1" untrained={[]} />);
    expect(
      await screen.findByRole("link", { name: "メニューを作る" }),
    ).toHaveAttribute("href", "/routines/new");
  });

  it("記録中なら「記録を再開」だけを出す", async () => {
    await localDb.routines.put(CHEST_DAY);
    await startWorkout();
    render(<StartWorkout userId="u1" untrained={[]} />);
    expect(
      await screen.findByRole("link", { name: "記録を再開" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "胸の日を開始" }),
    ).not.toBeInTheDocument();
  });
});

describe("メニューのおすすめ（F-37）", () => {
  const LEG_DAY = {
    id: "0190a000-0000-7000-8000-0000000000bb",
    name: "脚の日",
    items: [
      {
        exercise: {
          ...BENCH,
          id: "0190a000-0000-7000-8000-0000000000cc",
          name: "スクワット",
          bodyPart: "LEGS" as const,
        },
        targetSets: 3,
        targetReps: 5,
        targetWeightKg: 100,
        restSeconds: 120,
      },
    ],
  };

  it("最近やっていない部位を含むメニューに「おすすめ」を付け、目安であることを書く", async () => {
    await localDb.routines.bulkPut([CHEST_DAY, LEG_DAY]);
    render(<StartWorkout userId="u1" untrained={["LEGS", "SHOULDERS"]} />);

    const leg = await screen.findByRole("button", { name: "脚の日を開始" });
    expect(leg).toHaveTextContent("おすすめ：最近やっていない脚を含む");
    expect(
      screen.getByRole("button", { name: "胸の日を開始" }),
    ).not.toHaveTextContent("おすすめ");
    expect(
      screen.getByText("おすすめは、直近7日間の記録にもとづく目安です。"),
    ).toBeInTheDocument();
  });

  it("やっていない部位を含むメニューがなければ、おすすめを出さない", async () => {
    await localDb.routines.put(CHEST_DAY);
    render(<StartWorkout userId="u1" untrained={["LEGS"]} />);
    await screen.findByRole("button", { name: "胸の日を開始" });
    expect(screen.queryByText(/おすすめ/)).not.toBeInTheDocument();
  });
});
