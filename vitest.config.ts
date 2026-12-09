import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    include: [
      "shared/src/**/*.test.ts",
      "action/src/**/*.test.ts",
      "api/src/**/*.test.ts",
      "infra/test/**/*.test.ts",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
    },
  },
});
