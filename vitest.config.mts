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
    // One Postgres for the whole run (the same major version as Supabase's), on this computer, gone when the run ends:
    // each file that needs a database copies a template made from the migrations (tests/helpers/postgres.ts).
    globalSetup: ["tests/helpers/postgres.ts"],
    // Many tests write to a real (temporary) database. On a small, busy machine one can take longer than the default
    // five seconds without anything being wrong; a test that is really stuck still fails.
    testTimeout: 20_000,
    // (copying the template for a file, and the files' own connections, take longer on a busy machine: few
    // files at once (two, below), and half a minute for what runs before and after them)
    hookTimeout: 30_000,
    // (two at a time: each holds a test file's whole app, and this computer has little memory to spare; the full run is
    // GitHub's job, .github/workflows/checks.yml, and `npm run test:changed` runs only what a change touches)
    maxWorkers: 2,
    // (next-auth imports "next/server" with no file ending, which only a bundler can follow: tests/passkey-sign-in.test.ts)
    server: { deps: { inline: ["next-auth"] } },
  },
});
