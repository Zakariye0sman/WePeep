// What prosophic.com shows while the app is not open (scripts/coming-soon.mjs), on a port of the system's choosing.
// What must hold: the page at the site's address, still (no script beyond letting an old service worker go), with the
// phone, "Coming soon to iOS and Android", the two stores' badges and a footer (the owner, 29 October 2026); a short
// privacy page; every
// other address the same page, said to be gone (so that search engines drop what was there), and never a file from this
// folder (the databases, the settings, the uploads); nothing can be sent to it; no cookie; the page keeps nothing and
// fetches nothing from anywhere else; and an old copy of the app's service worker is let go of.
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const { comingSoon, PAGE, STORE_LINKS } = await import("../scripts/coming-soon.mjs");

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
  it("is what the site's address shows: the phone, the words, the badges and the footer, with no button and no cookie", async () => {
    const answer = await fetch(base);
    expect(answer.status).toBe(200);
    const page = await answer.text();
    expect(page).toContain("<title>Prosophic · Coming soon</title>");
    expect(page).toContain("<span>Coming soon</span> to iOS and Android");
    expect(page).toContain('<img class="logo" src="/logo-512.png"');
    expect(page).toContain('class="island"');   // (an iPhone 14 Pro: its Dynamic Island)
    expect(page).not.toMatch(/<script[^>]+src=|type="module"|<canvas/);   // (nothing moves, nothing plays)
    expect(page).toMatch(/© 20\d\d Prosophic · <a href="\/privacy">Privacy Policy<\/a>/);
    expect(page).not.toMatch(/<button|role="button"|<input|<select/);
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(answer.headers.get("x-frame-options")).toBe("DENY");
  });

  it("shows the stores' own badges, which link to the app once it is there", () => {
    expect(PAGE).toContain('alt="Download on the App Store"');
    expect(PAGE).toContain('alt="Get it on Google Play"');
    expect(PAGE).toContain(STORE_LINKS.appStore ? `href="${STORE_LINKS.appStore}"` : '<span class="badge apple">');
    expect(PAGE).toContain(STORE_LINKS.googlePlay ? `href="${STORE_LINKS.googlePlay}"` : '<span class="badge google">');
  });

  it("answers every other address with the same page, saying what was there is gone, and serves none of this folder", async () => {
    for (const at of ["/post/abc", "/@someone", "/signin", "/media/0123456789abcdef", "/live.db", "/.env.production.local", "/storage-live/media/2026/10/a.jpg", "/backups/", "/scripts/coming-soon.mjs"]) {
      const answer = await fetch(base + at, { redirect: "manual" });
      expect(answer.status, at).toBe(410);
      expect(answer.headers.get("x-robots-tag"), at).toBe("noindex");
      expect(await answer.text(), at).toContain("<span>Coming soon</span>");
    }
  });

  it("serves everything the page asks for, from this site alone", async () => {
    const asked = [...PAGE.matchAll(/(?:src|href)="([^"#]+)"|url\((\/[^)]+)\)/g)].map((found) => found[1] ?? found[2]);
    expect(asked).toEqual(expect.arrayContaining(["/logo-512.png", "/privacy", "/badges/app-store.svg", "/badges/google-play.png", "/fonts/Fraunces-Variable.woff2", "/favicon.ico"]));
    for (const at of [...asked, "/preview.jpg", "/logo-512.png"]) {
      expect(at, at).toMatch(/^\//);
      const answer = await fetch(base + at);
      expect(answer.status, at).toBe(200);
      expect((await answer.arrayBuffer()).byteLength, at).toBeGreaterThan(100);
    }
    expect(PAGE).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    // (the one address of its own: the picture a link to it shows elsewhere)
    expect([...PAGE.matchAll(/https?:\/\/[^"' )]+/g)].map((found) => found[0])).toEqual(["https://prosophic.com/preview.jpg"]);
  });

  it("has a privacy page that says plainly what it collects: nothing", async () => {
    const answer = await fetch(`${base}/privacy`);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("set-cookie")).toBeNull();
    const page = await answer.text();
    expect(page).toContain("<h1>Privacy Policy</h1>");
    expect(page).toMatch(/<h2>What we collect<\/h2>\s*<p>Nothing\./);
    expect(page).toContain("Cloudflare");
    expect(page).toContain("contact@prosophic.com");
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
