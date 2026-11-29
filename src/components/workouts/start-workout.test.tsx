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
    render(<StartWorkout userId="u1" />);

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
    render(<StartWorkout userId="u1" />);
    expect(
      await screen.findByRole("link", { name: "メニューを作る" }),
    ).toHaveAttribute("href", "/routines/new");
  });

  it("記録中なら「記録を再開」だけを出す", async () => {
    await localDb.routines.put(CHEST_DAY);
    await startWorkout();
    render(<StartWorkout userId="u1" />);
    expect(
      await screen.findByRole("link", { name: "記録を再開" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "胸の日を開始" }),
    ).not.toBeInTheDocument();
  });
});
