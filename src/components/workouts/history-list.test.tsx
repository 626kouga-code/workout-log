import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExerciseItem } from "@/lib/exercise";
import type { HistoryItem } from "@/server/workouts/history-service";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

// 端末からの送信が終わったことを、テストから知らせられるようにする
const sentListeners = new Set<() => void>();
let recentlySent = false;
vi.mock("@/client/workouts/outbox", () => ({
  onChangesSent: (listener: () => void) => {
    sentListeners.add(listener);
    return () => sentListeners.delete(listener);
  },
  sentRecently: () => recentlySent,
  RECENT_SYNC_MS: 5_000,
}));

const { HistoryList } = await import("./history-list");

const BENCH: ExerciseItem = {
  id: "01a21000-8800-7000-8000-000000000001",
  name: "ベンチプレス",
  bodyPart: "CHEST",
  kind: "WEIGHT",
  isPreset: true,
  hidden: false,
};
const SQUAT: ExerciseItem = {
  ...BENCH,
  id: "01a21000-8800-7000-8000-000000000002",
  name: "スクワット",
  bodyPart: "LEGS",
};

function item(id: string, overrides: Partial<HistoryItem> = {}): HistoryItem {
  return {
    id,
    performedOn: "2026-11-29",
    startedAt: "2026-11-29T01:00:00.000Z", // 日本時間 10:00
    durationMinutes: 45,
    exerciseNames: ["ベンチプレス", "スクワット"],
    completedSetCount: 6,
    volumeKg: 3200,
    ...overrides,
  };
}

const fetchMock = vi.fn();

function renderList(initialPage: {
  items: HistoryItem[];
  nextCursor: string | null;
}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  return render(
    <QueryClientProvider client={client}>
      <HistoryList initialPage={initialPage} exercises={[BENCH, SQUAT]} />
    </QueryClientProvider>,
  );
}

const jsonResponse = (body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
  });

beforeEach(() => {
  refresh.mockReset();
  sentListeners.clear();
  recentlySent = false;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("履歴リスト", () => {
  it("サーバーで取った最初のページを、取り直さずに表示する", () => {
    renderList({ items: [item("w1")], nextCursor: null });

    const row = within(screen.getByRole("list", { name: "履歴" })).getByRole(
      "listitem",
    );
    expect(row).toHaveTextContent("11/29（日）");
    expect(row).toHaveTextContent("10:00〜・45 分");
    expect(row).toHaveTextContent("ベンチプレス、スクワット");
    expect(row).toHaveTextContent("6 セット・3,200 kg");
    expect(screen.queryByRole("button", { name: "もっと見る" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("記録がなければその旨を出す", () => {
    renderList({ items: [], nextCursor: null });
    expect(screen.getByText(/まだ記録がありません/)).toBeInTheDocument();
  });

  it("「もっと見る」で、カーソルを付けて続きを取る", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        items: [item("w2", { performedOn: "2026-11-28" })],
        nextCursor: null,
      }),
    );
    renderList({ items: [item("w1")], nextCursor: "w1" });

    fireEvent.click(screen.getByRole("button", { name: "もっと見る" }));

    expect(await screen.findByText("11/28（土）")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/workouts?cursor=w1");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "もっと見る" })).toBeNull();
  });

  it("部位で絞り込むと、その条件で取り直し、種目の選択肢もその部位だけになる", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [], nextCursor: null }));
    renderList({ items: [item("w1")], nextCursor: null });

    fireEvent.change(screen.getByLabelText("部位で絞り込む"), {
      target: { value: "LEGS" },
    });

    expect(
      await screen.findByText("条件に合う記録がありません。"),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/workouts?bodyPart=LEGS");
    const options = within(
      screen.getByLabelText("種目で絞り込む"),
    ).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "すべての種目",
      "スクワット",
    ]);
  });

  it("続きを取れなければ、再試行のボタンを出す", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderList({ items: [item("w1")], nextCursor: "w1" });

    fireEvent.click(screen.getByRole("button", { name: "もっと見る" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "続きを読み込めませんでした",
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("端末からの送信が終わったら、カレンダーと履歴を取り直す", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ items: [item("w2"), item("w1")], nextCursor: null }),
    );
    renderList({ items: [item("w1")], nextCursor: null });
    expect(fetchMock).not.toHaveBeenCalled();

    for (const listener of sentListeners) listener();

    expect(refresh).toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(2),
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/workouts?");
  });

  it("画面を開く直前に送り終えていたら、開いたときに取り直す", async () => {
    recentlySent = true;
    fetchMock.mockResolvedValue(
      jsonResponse({ items: [item("w2"), item("w1")], nextCursor: null }),
    );
    renderList({ items: [item("w1")], nextCursor: null });

    expect(refresh).toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(2),
    );
  });
});
