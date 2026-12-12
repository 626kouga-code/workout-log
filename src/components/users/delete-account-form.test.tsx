import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { localDb } from "@/client/workouts/local-db";
import { enqueue } from "@/client/workouts/outbox";
import { clearLocalDb } from "@/client/workouts/test-helpers";
import { newId } from "@/lib/id";
import { AFTER_DELETE_PATH, DeleteAccountForm } from "./delete-account-form";

const deleteAccountAction = vi.fn();
vi.mock("@/server/users/actions", () => ({
  deleteAccountAction: (input: unknown) => deleteAccountAction(input),
}));

const navigate = vi.fn();

function submitWith(password: string) {
  render(<DeleteAccountForm navigate={navigate} />);
  fireEvent.change(screen.getByLabelText("パスワード"), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole("button", { name: "退会する" }));
}

beforeEach(async () => {
  await clearLocalDb();
  deleteAccountAction.mockReset().mockResolvedValue({ ok: true });
  navigate.mockReset();
});

describe("DeleteAccountForm", () => {
  it("退会できたら、端末に残った送信待ちも消してトップへ移る", async () => {
    await enqueue({
      changeId: newId(),
      id: newId(),
      clientUpdatedAt: new Date().toISOString(),
      entity: "set",
      op: "delete",
    });
    submitWith("password123");

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(AFTER_DELETE_PATH),
    );
    expect(deleteAccountAction).toHaveBeenCalledWith({
      password: "password123",
    });
    expect(await localDb.outbox.count()).toBe(0);
    expect(
      screen.getByRole("button", { name: "退会しています…" }),
    ).toBeDisabled();
  });

  it("パスワードが違えば、その欄にエラーを出して移らない", async () => {
    deleteAccountAction.mockResolvedValue({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "パスワードが違います",
        fieldErrors: { password: ["パスワードが違います"] },
      },
    });
    submitWith("wrong");

    expect(await screen.findByText("パスワードが違います")).toBeInTheDocument();
    expect(screen.getByLabelText("パスワード")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it("パスワードが空なら送らない", async () => {
    submitWith("");
    expect(
      await screen.findByText("パスワードを入力してください"),
    ).toBeInTheDocument();
    expect(deleteAccountAction).not.toHaveBeenCalled();
  });
});
