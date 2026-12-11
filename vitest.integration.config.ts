import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["server/src/**/*.integration.test.ts"],
    setupFiles: ["./tests/setup.ts"],
  },
});
