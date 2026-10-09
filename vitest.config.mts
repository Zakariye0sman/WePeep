import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // (the counts the server keeps in memory start from nothing before each test: tests/helpers/fresh-counts.ts)
    setupFiles: ["tests/helpers/fresh-counts.ts"],
    // Many tests write to a real (temporary) database. On a small, busy machine one can take longer than the default
    // five seconds without anything being wrong; a test that is really stuck still fails.
    testTimeout: 20_000,
  },
});
