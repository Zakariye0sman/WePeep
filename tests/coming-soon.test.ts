// What prosophic.com shows while the site is not open (scripts/coming-soon.mjs), on a port of the system's choosing.
// What must hold: the page at the site's address; every other address the same page, said to be gone (so that search
// engines drop what was there), and never a file from this folder (the databases, the settings, the uploads); nothing
// can be sent to it; no cookie; and an old copy of the app's service worker is let go of.
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const { comingSoon } = await import("../scripts/coming-soon.mjs");

const server = comingSoon();
let base = "";
beforeAll(
  () =>
    new Promise<void>((started) =>
      server.listen(0, "127.0.0.1", () => {
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        started();
      }),
    ),
);
afterAll(() => new Promise<void>((stopped) => server.close(() => stopped())));

describe("the coming-soon page", () => {
  it("is what the site's address shows, with no cookie", async () => {
    const answer = await fetch(base);
    expect(answer.status).toBe(200);
    const page = await answer.text();
    expect(page).toContain("<title>Prosophic · Coming soon</title>");
    expect(page).toContain(">Coming soon<");
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(answer.headers.get("x-frame-options")).toBe("DENY");
  });

  it("answers every other address with the same page, saying what was there is gone, and serves none of this folder", async () => {
    for (const at of ["/post/abc", "/@someone", "/signin", "/media/0123456789abcdef", "/live.db", "/.env.production.local", "/storage-live/media/2026/10/a.jpg", "/backups/"]) {
      const answer = await fetch(base + at, { redirect: "manual" });
      expect(answer.status, at).toBe(410);
      expect(answer.headers.get("x-robots-tag"), at).toBe("noindex");
      expect(await answer.text(), at).toContain(">Coming soon<");
    }
  });

  it("serves the pictures it shows", async () => {
    for (const at of ["/wordmark-mark.png", "/wordmark-name.png", "/favicon.ico"]) {
      const answer = await fetch(base + at);
      expect(answer.status, at).toBe(200);
      expect((await answer.arrayBuffer()).byteLength, at).toBeGreaterThan(100);
    }
  });

  it("takes nothing sent to it", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      const answer = await fetch(`${base}/api/posts`, { method, body: method === "DELETE" ? undefined : "{}" });
      expect(answer.status, method).toBe(503);
      expect(await answer.json()).toEqual({ error: "Prosophic is not open yet." });
    }
  });

  it("lets go of an old copy of the app's service worker, and asks search engines to keep only the page", async () => {
    const worker = await (await fetch(`${base}/sw.js`)).text();
    expect(worker).toContain("caches.delete");
    expect(worker).toContain("registration.unregister()");
    expect(await (await fetch(`${base}/robots.txt`)).text()).toBe("User-agent: *\nAllow: /\n");
  });
});
