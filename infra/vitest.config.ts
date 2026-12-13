import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // CDK の組み立ては 1 回数秒かかる
    testTimeout: 60_000,
  },
});
