import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ViewerStatus } from "@/components/posts/like-button";
import { FollowButton } from "./follow-button";

const followAction = vi.fn();
const unfollowAction = vi.fn();
vi.mock("@/server/users/actions", () => ({
  followAction: (handle: string) => followAction(handle),
  unfollowAction: (handle: string) => unfollowAction(handle),
}));

// タイムライン（投稿カード → いいねの Server Action）までは読み込まない
vi.mock("@/components/posts/timeline", () => ({
  TIMELINE_QUERY_KEY: ["timeline"],
}));

function renderButton(viewer: ViewerStatus, following = false, count = 3) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <FollowButton
        handle="hanako"
        initialFollowing={following}
        initialFollowerCount={count}
        viewer={viewer}
      />
    </QueryClientProvider>,
  );
}

const followerLink = () => screen.getByRole("link", { name: /フォロワー/ });

beforeEach(() => {
  followAction.mockReset().mockResolvedValue({
    ok: true,
    data: { following: true, followerCount: 5 },
  });
  unfollowAction.mockReset().mockResolvedValue({
    ok: true,
    data: { following: false, followerCount: 4 },
  });
});

describe("フォローボタン（F-72）", () => {
  it("押すとすぐフォロー中になり、サーバーの数に合わせる", async () => {
    renderButton("verified");
    fireEvent.click(screen.getByRole("button", { name: "フォローする" }));
    expect(
      screen.getByRole("button", { name: "フォローを解除" }),
    ).toBeInTheDocument();
    expect(followerLink()).toHaveTextContent("4 フォロワー");
    await waitFor(() =>
      expect(followerLink()).toHaveTextContent("5 フォロワー"),
    );
    expect(followAction).toHaveBeenCalledWith("hanako");
  });

  it("フォロー中なら解除する", async () => {
    renderButton("verified", true, 5);
    fireEvent.click(screen.getByRole("button", { name: "フォローを解除" }));
    await waitFor(() =>
      expect(followerLink()).toHaveTextContent("4 フォロワー"),
    );
    expect(unfollowAction).toHaveBeenCalledWith("hanako");
  });

  it("失敗したら元に戻し、理由を出す", async () => {
    followAction.mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL_ERROR", message: "うまくいきませんでした" },
    });
    renderButton("verified");
    fireEvent.click(screen.getByRole("button", { name: "フォローする" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "うまくいきませんでした",
    );
    expect(
      screen.getByRole("button", { name: "フォローする" }),
    ).toBeInTheDocument();
    expect(followerLink()).toHaveTextContent("3 フォロワー");
  });

  it("メールアドレスが未確認なら、送らずに案内を出す", () => {
    renderButton("unverified");
    fireEvent.click(screen.getByRole("button", { name: "フォローする" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "メールアドレスの確認が必要です",
    );
    expect(followAction).not.toHaveBeenCalled();
  });

  it("未ログインなら、ログインへの案内（戻り先はプロフィール）", () => {
    renderButton("guest");
    expect(
      screen.getByRole("link", { name: "ログインしてフォロー" }),
    ).toHaveAttribute("href", "/login?next=%2Fusers%2Fhanako");
  });
});
