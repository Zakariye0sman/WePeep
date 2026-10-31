// End-to-end smoke tests: a real browser against the real app, on its own port and its own throwaway database.
// The browser is the Edge already installed on the machine (nothing is downloaded), or on GitHub's machines the Chromium
// put there for the run (.github/workflows/screens.yml), headless and muted; each run uses a fresh, isolated profile.
import { defineConfig } from "@playwright/test";

const PORT = process.env.E2E_PORT ?? "3100";

export default defineConfig({
  testDir: "./e2e",
  timeout: 240_000,   // (a small, busy machine: a test that signs in, sets up and publishes takes a while)
  expect: { timeout: 45_000 },   // (a page is compiled the first time it is asked for, which is slow on a small machine)
  workers: 1,
  reporter: "line",
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.CI ? undefined : "msedge",
    headless: true,
    // (muted; and in place of a real camera and microphone, the browser's own stand-ins, allowed without asking:
    // the app records clips, and a test must never switch on the camera of the computer it runs on)
    launchOptions: { args: ["--mute-audio", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
    permissions: ["camera", "microphone"],
    viewport: { width: 390, height: 800 },   // a phone first: people report from the street
    // The tests start as someone who has already read the notice about cookies (so it is not in the way of what they
    // press); the test of the notice itself starts without this.
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: "prosophic.cookie-notice", value: "2026-01-01" }] }] },
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: `http://localhost:${PORT}/signin`,
    reuseExistingServer: false,
    timeout: 300_000,   // (the first page is compiled before the server answers: slow on a small, busy machine)
  },
});
