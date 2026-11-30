import { describe, expect, it, vi } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { withDeadlockRetry } from "./db-retry";

// server-only は React Server Components の外で読むとエラーになるため、空にする
vi.mock("server-only", () => ({}));

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("error", {
    code,
    clientVersion: "test",
  });

const noWait = () => Promise.resolve();

describe("withDeadlockRetry", () => {
  it("デッドロック（P2034）が 2 回続いても、3 回目で成功すればその結果を返す", async () => {
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(prismaError("P2034"))
      .mockRejectedValueOnce(prismaError("P2034"))
      .mockResolvedValueOnce("ok");

    await expect(withDeadlockRetry(run, { wait: noWait })).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("デッドロックが続くと、3 回で諦めてエラーを投げる", async () => {
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(prismaError("P2034"));

    await expect(
      withDeadlockRetry(run, { wait: noWait }),
    ).rejects.toMatchObject({ code: "P2034" });
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("ほかのエラー（一意制約違反など）はやり直さない", async () => {
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(prismaError("P2002"));

    await expect(
      withDeadlockRetry(run, { wait: noWait }),
    ).rejects.toMatchObject({ code: "P2002" });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("やり直すたびに待ち時間を長くする", async () => {
    const wait = vi.fn<(ms: number) => Promise<void>>(noWait);
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(prismaError("P2034"))
      .mockRejectedValueOnce(prismaError("P2034"))
      .mockResolvedValueOnce("ok");

    await withDeadlockRetry(run, { wait });
    const [first, second] = wait.mock.calls.map(([ms]) => ms);
    expect(first).toBeGreaterThanOrEqual(20);
    expect(first).toBeLessThan(40);
    expect(second).toBeGreaterThanOrEqual(40);
    expect(second).toBeLessThan(60);
  });
});
