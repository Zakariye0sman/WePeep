// What prosophic.com shows while the site is not open (scripts/coming-soon.mjs), on a port of the system's choosing.
// What must hold: the page at the site's address; every other address the same page, said to be gone (so that search
// engines drop what was there), and never a file from this folder (the databases, the settings, the uploads); nothing
// can be sent to it; no cookie; and an old copy of the app's service worker is let go of. Its opening (23 October 2026)
// is silent until asked, can be skipped, is still for a device that asks for less motion, keeps nothing, fetches
// nothing from anywhere else, and draws the same scenery every time.
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const { comingSoon, PAGE } = await import("../scripts/coming-soon.mjs");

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

  it("serves every picture and font the page asks for, and nothing from anywhere else", async () => {
    const asked = [...PAGE.matchAll(/(?:src|href)="([^"#]+)"|url\((\/[^)]+)\)/g)].map((found) => found[1] ?? found[2]);
    expect(asked).toEqual(expect.arrayContaining(["/wordmark.png", "/wordmark-mark.png", "/fonts/Fraunces-Variable.woff2", "/fonts/Inter-Variable.woff2", "/favicon.ico"]));
    for (const at of asked) {
      expect(at, at).toMatch(/^\//);
      const answer = await fetch(base + at);
      expect(answer.status, at).toBe(200);
      expect((await answer.arrayBuffer()).byteLength, at).toBeGreaterThan(100);
    }
    // (the one address of its own: the picture a link to it shows elsewhere)
    expect([...PAGE.matchAll(/https?:\/\/[^"' )]+/g)].map((found) => found[0])).toEqual(["https://prosophic.com/logo-512.png"]);
  });

  it("opens without a sound until asked, can be skipped, is still for less motion, and keeps nothing", async () => {
    expect(PAGE).toContain('class="sound" aria-pressed="false"');
    expect(PAGE).toContain(">Skip intro<");
    expect(PAGE).toMatch(/prefers-reduced-motion: reduce\)"\)\.matches\) \{ document\.documentElement\.classList\.add\("intro"\)/);
    expect(PAGE).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    for (const mark of ["<!-- sky -->", "<!-- land -->", "<!-- fore -->", "/* scene */"]) expect(PAGE, mark).not.toContain(mark);
    // (the scenery is drawn the same every time)
    const scenery = await import("../scripts/coming-soon/scenery.mjs");
    expect(scenery.landLayers()).toBe(scenery.landLayers());
    expect(PAGE).toContain(scenery.foreLayers());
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
