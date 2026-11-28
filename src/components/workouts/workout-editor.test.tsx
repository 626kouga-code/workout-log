import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkoutDetail } from "@/server/workouts/edit-service";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const updateWorkoutAction = vi.fn();
const deleteWorkoutAction = vi.fn();
vi.mock("@/server/workouts/actions", () => ({
  updateWorkoutAction,
  deleteWorkoutAction,
}));

const forgetLocalWorkout = vi.fn();
vi.mock("@/client/workouts/actions", () => ({ forgetLocalWorkout }));

const { WorkoutEditor } = await import("./workout-editor");

const WORKOUT: WorkoutDetail = {
  id: "w1",
  performedOn: "2026-11-25",
  startedAt: "2026-11-25T01:00:00.000Z",
  finishedAt: "2026-11-25T01:45:00.000Z",
  note: "メモ",
  exercises: [
    {
      id: "we1",
      name: "ベンチプレス",
      kind: "WEIGHT",
      sets: [
        {
          id: "s1",
          weightKg: 80,
          reps: 8,
          durationSeconds: null,
          distanceM: null,
          completed: true,
        },
        {
          id: "s2",
          weightKg: 80,
          reps: 6,
          durationSeconds: null,
          distanceM: null,
          completed: true,
        },
      ],
    },
    {
      id: "we2",
      name: "ランニング",
      kind: "CARDIO",
      sets: [
        {
          id: "s3",
          weightKg: null,
          reps: null,
          durationSeconds: 1200,
          distanceM: 3000,
          completed: true,
        },
      ],
    },
  ],
};

function renderEditor() {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <WorkoutEditor workout={WORKOUT} />
    </QueryClientProvider>,
  );
  return { invalidate };
}

beforeEach(() => {
  push.mockReset();
  updateWorkoutAction.mockReset().mockResolvedValue({ ok: true });
  deleteWorkoutAction.mockReset().mockResolvedValue({ ok: true });
  forgetLocalWorkout.mockReset().mockResolvedValue(undefined);
});

describe("ワークアウトの編集", () => {
  it("種別に合う入力欄に、今の値を出す（有酸素は分と km）", () => {
    renderEditor();
    expect(screen.getByLabelText("実施日")).toHaveValue("2026-11-25");
    expect(screen.getByLabelText("メモ")).toHaveValue("メモ");
    const bench = screen.getByRole("region", { name: "ベンチプレス" });
    expect(
      within(bench).getByRole("textbox", { name: "1セット目の重量（kg）" }),
    ).toHaveValue("80");
    const running = screen.getByRole("region", { name: "ランニング" });
    expect(
      within(running).getByRole("textbox", { name: "1セット目の時間（分）" }),
    ).toHaveValue("20");
    expect(
      within(running).getByRole("textbox", { name: "1セット目の距離（km）" }),
    ).toHaveValue("3");
  });

  it("直した値と、消したセット・種目を反映して保存し、記録トップへ戻る", async () => {
    const { invalidate } = renderEditor();
    fireEvent.change(screen.getByLabelText("メモ"), {
      target: { value: "重かった" },
    });
    const bench = screen.getByRole("region", { name: "ベンチプレス" });
    const weight = within(bench).getByRole("textbox", {
      name: "1セット目の重量（kg）",
    });
    fireEvent.change(weight, { target: { value: "82.5" } });
    fireEvent.blur(weight);
    fireEvent.click(
      screen.getByRole("button", { name: "ベンチプレスの2セット目を削除" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "ランニングを削除" }));

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/workouts"));
    expect(updateWorkoutAction).toHaveBeenCalledWith("w1", {
      performedOn: "2026-11-25",
      note: "重かった",
      exercises: [
        {
          id: "we1",
          sets: [
            {
              id: "s1",
              weightKg: 82.5,
              reps: 8,
              durationSeconds: null,
              distanceM: null,
            },
          ],
        },
      ],
    });
    expect(forgetLocalWorkout).toHaveBeenCalledWith("w1");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["workout-history"] });
  });

  it("保存できなければ、理由を出してその画面に残る", async () => {
    updateWorkoutAction.mockResolvedValue({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "完了にするには回数を入れてください",
      },
    });
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "完了にするには回数を入れてください",
    );
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();
  });

  it("削除は確認してから行う", async () => {
    renderEditor();
    fireEvent.click(
      screen.getByRole("button", { name: "このワークアウトを削除" }),
    );
    expect(deleteWorkoutAction).not.toHaveBeenCalled();

    fireEvent.click(
      within(screen.getByRole("group", { name: "削除の確認" })).getByRole(
        "button",
        { name: "削除する" },
      ),
    );

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/workouts"));
    expect(deleteWorkoutAction).toHaveBeenCalledWith("w1");
    expect(forgetLocalWorkout).toHaveBeenCalledWith("w1");
  });
});
