import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getLocalSettings } from "@/client/settings/settings-store";
import { KeepAwakeToggle } from "./keep-awake-toggle";

const updateSettingsAction = vi.fn();
vi.mock("@/server/users/actions", () => ({
  updateSettingsAction: (input: unknown) => updateSettingsAction(input),
}));

const toggle = () =>
  screen.getByRole("switch", { name: "記録中に画面を消さない" });

describe("画面スリープ防止のスイッチ（KeepAwakeToggle）", () => {
  beforeEach(() => {
    localStorage.clear();
    updateSettingsAction.mockReset();
  });

  it("押すと切り替えて保存し、端末の写しも書き換える", async () => {
    updateSettingsAction.mockResolvedValue({ ok: true, data: undefined });
    render(<KeepAwakeToggle initial={true} />);
    expect(toggle()).toHaveAttribute("aria-checked", "true");

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-checked", "false");
    await waitFor(() => expect(toggle()).toBeEnabled());
    expect(updateSettingsAction).toHaveBeenCalledWith({
      keepScreenAwake: false,
    });
    expect(getLocalSettings()).toEqual({ keepScreenAwake: false });
  });

  it("保存できなかったら元に戻し、理由を出す", async () => {
    updateSettingsAction.mockResolvedValue({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "ログインしてください" },
    });
    render(<KeepAwakeToggle initial={true} />);

    fireEvent.click(toggle());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "ログインしてください",
    );
    expect(toggle()).toHaveAttribute("aria-checked", "true");
    expect(getLocalSettings()).toEqual({ keepScreenAwake: true });
  });

  it("圏外などで送れなかったら元に戻す", async () => {
    updateSettingsAction.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<KeepAwakeToggle initial={false} />);

    fireEvent.click(toggle());
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "保存できませんでした",
    );
    expect(toggle()).toHaveAttribute("aria-checked", "false");
  });
});
