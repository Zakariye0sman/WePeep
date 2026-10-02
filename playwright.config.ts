// End-to-end smoke tests: a real browser against the real app, on its own port and its own throwaway database.
// The browser is the Edge already installed on the machine (nothing is downloaded), headless and muted; each run uses
// a fresh, isolated profile.
import { defineConfig } from "@playwright/test";

const PORT = process.env.E2E_PORT ?? "3100";

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: "line",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: "msedge",
    headless: true,
    launchOptions: { args: ["--mute-audio"] },
    viewport: { width: 390, height: 800 },   // a phone first: people report from the street
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: `http://localhost:${PORT}/signin`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
