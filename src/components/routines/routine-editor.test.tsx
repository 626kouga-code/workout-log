import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ExerciseItem } from "@/lib/exercise";
import type { RoutineDetail } from "@/server/routines/routine-service";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const createRoutineAction = vi.fn();
const updateRoutineAction = vi.fn();
const deleteRoutineAction = vi.fn();
vi.mock("@/server/routines/actions", () => ({
  createRoutineAction,
  updateRoutineAction,
  deleteRoutineAction,
}));

// jsdom には <dialog> の showModal がないので、種目選択は開いたら種目のボタンを出すだけにする
vi.mock("@/components/exercises/exercise-picker", () => ({
  ExercisePicker: ({
    open,
    exercises,
    onSelect,
    onClose,
  }: {
    open: boolean;
    exercises: ExerciseItem[];
    onSelect: (exercise: ExerciseItem) => void;
    onClose: () => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="種目を選ぶ">
        {exercises.map((exercise) => (
          <button
            key={exercise.id}
            type="button"
            onClick={() => {
              onSelect(exercise);
              onClose();
            }}
          >
            {exercise.name}
          </button>
        ))}
      </div>
    ) : null,
}));

const { RoutineEditor } = await import("./routine-editor");

const exercise = (
  id: string,
  name: string,
  kind: ExerciseItem["kind"],
): ExerciseItem => ({
  id,
  name,
  bodyPart: "CHEST",
  kind,
  isPreset: true,
  hidden: false,
});

const EXERCISES = [
  exercise("e-bench", "ベンチプレス", "WEIGHT"),
  exercise("e-push", "腕立て伏せ", "BODYWEIGHT"),
  exercise("e-run", "ランニング", "CARDIO"),
];

const ROUTINE: RoutineDetail = {
  id: "r1",
  name: "胸の日",
  items: [
    {
      exerciseId: "e-bench",
      exerciseName: "ベンチプレス",
      kind: "WEIGHT",
      targetSets: 3,
      targetReps: 10,
      targetWeightKg: 60,
      restSeconds: 90,
    },
    {
      exerciseId: "e-push",
      exerciseName: "腕立て伏せ",
      kind: "BODYWEIGHT",
      targetSets: 3,
      targetReps: 15,
      targetWeightKg: null,
      restSeconds: 60,
    },
  ],
};

const itemNames = () =>
  screen.getAllByRole("listitem").map((li) => li.getAttribute("aria-label"));

const addExercise = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: "種目を追加" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name }),
  );
};

beforeEach(() => {
  push.mockReset();
  createRoutineAction
    .mockReset()
    .mockResolvedValue({ ok: true, data: { id: "new" } });
  updateRoutineAction.mockReset().mockResolvedValue({ ok: true });
  deleteRoutineAction.mockReset().mockResolvedValue({ ok: true });
});

describe("新しいメニュー", () => {
  it("名前を付け、種目を足して保存すると、メニュー一覧へ戻る", async () => {
    render(<RoutineEditor exercises={EXERCISES} />);
    fireEvent.change(screen.getByLabelText("メニュー名"), {
      target: { value: "全身" },
    });
    addExercise("ベンチプレス");
    addExercise("ランニング");

    const weight = screen.getByRole("textbox", {
      name: "ベンチプレスの重量（kg）",
    });
    fireEvent.change(weight, { target: { value: "62.5" } });
    fireEvent.blur(weight);

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/routines"));
    expect(createRoutineAction).toHaveBeenCalledWith({
      name: "全身",
      items: [
        {
          exerciseId: "e-bench",
          targetSets: 3,
          targetReps: 10,
          targetWeightKg: 62.5,
          restSeconds: 90,
        },
        {
          exerciseId: "e-run",
          targetSets: 3,
          targetReps: null,
          targetWeightKg: null,
          restSeconds: 90,
        },
      ],
    });
  });

  it("有酸素の種目には回数・重量の欄を出さない", () => {
    render(<RoutineEditor exercises={EXERCISES} />);
    addExercise("ランニング");
    expect(
      screen.queryByRole("textbox", { name: "ランニングの回数" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("textbox", { name: /ランニングの(重量|加重)/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "ランニングのセット数" }),
    ).toHaveValue("3");
  });

  it("新規作成では削除ボタンを出さない", () => {
    render(<RoutineEditor exercises={EXERCISES} />);
    expect(
      screen.queryByRole("button", { name: "このメニューを削除" }),
    ).not.toBeInTheDocument();
  });
});

describe("メニューの編集", () => {
  it("今の値を出し、並べ替え・削除を反映して保存する", async () => {
    render(<RoutineEditor routine={ROUTINE} exercises={EXERCISES} />);
    expect(screen.getByLabelText("メニュー名")).toHaveValue("胸の日");
    expect(
      screen.getByRole("textbox", { name: "腕立て伏せの休憩秒数" }),
    ).toHaveValue("60");
    expect(itemNames()).toEqual(["1. ベンチプレス", "2. 腕立て伏せ"]);

    // 先頭は上へ、末尾は下へ動かせない
    expect(
      screen.getByRole("button", { name: "ベンチプレスを上へ" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "腕立て伏せを下へ" }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "腕立て伏せを上へ" }));
    expect(itemNames()).toEqual(["1. 腕立て伏せ", "2. ベンチプレス"]);

    addExercise("ランニング");
    fireEvent.click(screen.getByRole("button", { name: "ベンチプレスを削除" }));
    expect(itemNames()).toEqual(["1. 腕立て伏せ", "2. ランニング"]);

    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/routines"));
    expect(updateRoutineAction).toHaveBeenCalledWith("r1", {
      name: "胸の日",
      items: [
        expect.objectContaining({ exerciseId: "e-push", restSeconds: 60 }),
        expect.objectContaining({ exerciseId: "e-run", targetReps: null }),
      ],
    });
  });

  it("保存できなければ、理由を項目の下に出してその画面に残る", async () => {
    updateRoutineAction.mockResolvedValue({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "入力内容を確認してください",
        fieldErrors: {
          name: ["メニュー名を入力してください"],
          "items.1.targetReps": ["回数を入力してください"],
        },
      },
    });
    render(<RoutineEditor routine={ROUTINE} exercises={EXERCISES} />);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "入力内容を確認してください",
    );
    expect(
      screen.getByText("メニュー名を入力してください"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("listitem", { name: "2. 腕立て伏せ" })).getByText(
        "回数を入力してください",
      ),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("20 種目になったら、それ以上は追加できない", () => {
    const full: RoutineDetail = {
      ...ROUTINE,
      items: Array.from({ length: 20 }, () => ROUTINE.items[0]),
    };
    render(<RoutineEditor routine={full} exercises={EXERCISES} />);
    expect(screen.getByRole("button", { name: "種目を追加" })).toBeDisabled();
  });

  it("削除は確認してから行う", async () => {
    render(<RoutineEditor routine={ROUTINE} exercises={EXERCISES} />);
    fireEvent.click(screen.getByRole("button", { name: "このメニューを削除" }));
    expect(deleteRoutineAction).not.toHaveBeenCalled();

    fireEvent.click(
      within(screen.getByRole("group", { name: "削除の確認" })).getByRole(
        "button",
        { name: "削除する" },
      ),
    );
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/routines"));
    expect(deleteRoutineAction).toHaveBeenCalledWith("r1");
  });
});
