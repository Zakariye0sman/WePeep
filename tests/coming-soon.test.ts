// What prosophic.com shows while the app is not open (scripts/coming-soon.mjs), on a port of the system's choosing.
// What must hold: the page at the site's address, still (no script beyond letting an old service worker go and sending
// the waitlist's form), with the phone, "Coming soon to iOS and Android", the two stores' badges and a footer (the owner,
// 29 October 2026), a line saying what the app does and who it is for, and a waitlist of one field and one button (the
// owner, 2 November 2026); the phone Apple's own picture of an iPhone 18 Pro, as it is, and its logo opening what the
// name means in a card beside it (the same day); a short privacy page;
// every other address the same page, said to be gone (so that search engines drop what was there), and never a file
// from this folder (the databases, the settings, the uploads); one address for search engines to show, www. sent to it
// and every other page noindex (the owner: "only one link"); nothing but an address for the waitlist can be sent to it,
// and only from the page; who is on the list is never told; no cookie; the page keeps nothing on the device and fetches
// nothing from anywhere else; and an old copy of the app's service worker is let go of.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const { comingSoon, HOME, PAGE, REFUSED, STORE_LINKS } = await import("../scripts/coming-soon.mjs");

const folder = mkdtempSync(path.join(tmpdir(), "waitlist-"));
const list = path.join(folder, "emails.jsonl");
const kept = () => {
  try {
    return readFileSync(list, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } catch {
    return [];
  }
};
const server = comingSoon(process.cwd(), { list });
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
afterAll(async () => {
  await new Promise<void>((stopped) => server.close(() => stopped()));
  rmSync(folder, { recursive: true, force: true });
});

describe("the coming-soon page", () => {
  it("is what the site's address shows: the phone, the words, the waitlist, the badges and the footer, with no cookie", async () => {
    const answer = await fetch(base);
    expect(answer.status).toBe(200);
    const page = await answer.text();
    expect(page).toContain("<title>Prosophic · Coming soon</title>");
    expect(page).toContain("<span>Coming soon</span> to iOS and Android");
    expect(page).toContain('<img class="logo" src="/logo-512.png"');
    expect(page).toContain('<img class="bezel" src="/iphone-18-pro.png"');   // (Apple's own picture of the phone)
    expect(page).not.toMatch(/<script[^>]+src=|type="module"|<canvas/);   // (nothing moves, nothing plays)
    expect(page).toMatch(/© 20\d\d Prosophic · <a href="\/privacy">Privacy Policy<\/a>/);
    // (what the app does and who it is for, beneath the heading)
    expect(page).toMatch(/<p class="pitch">Prosophic puts the news in the hands of the people:/);
    // (the waitlist: one field people see, one button, sent to the page's own address)
    expect(page).toContain('<form class="waitlist" method="post" action="/waitlist">');
    expect(page.match(/<button type="submit"/g)).toHaveLength(1);
    expect(page).toContain('<button type="submit">Join the waitlist</button>');
    expect(page.match(/<input(?![^>]*class="trap")/g)).toHaveLength(1);
    expect(page).toContain('type="email"');
    expect(page).not.toMatch(/<select|<textarea/);
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(answer.headers.get("x-frame-options")).toBe("DENY");
  });

  it("opens what the name means in a card beside the phone when its logo is pressed, never on the phone itself", () => {
    expect(PAGE).toMatch(/<button class="logo-button" type="button" aria-expanded="false" aria-controls="meaning"[^>]*><img class="logo" src="\/logo-512.png"/);
    const card = PAGE.slice(PAGE.indexOf('<div class="meaning"'), PAGE.indexOf('<div class="copy">'));
    expect(card).toMatch(/^<div class="meaning" id="meaning"[^>]* hidden>/);
    // (the owner's own words for it: pro- "for" + sophia "wisdom", "In favor of knowledge.")
    expect(card).toContain("<dt>pro-</dt><dd>for</dd><dt>sophia</dt><dd>wisdom, in Greek</dd>");
    expect(card).toContain('<p class="motto">In favor of knowledge.</p>');
    expect(card).toContain('<button class="close" type="button" aria-label="Close">');
    // (outside Apple's picture of the phone, which is never turned, flipped or animated: Apple's rules for it)
    expect(PAGE.indexOf('<div class="meaning"')).toBeGreaterThan(PAGE.indexOf('<img class="bezel"'));
    expect(PAGE).not.toMatch(/rotateY|backface-visibility|\.bezel[^{]*\{[^}]*(transform|animation)/);
    expect(PAGE).toContain("prefers-reduced-motion");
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
    const asked = [...PAGE.matchAll(/(?:src|href)="([^"#]+)"|url\((\/[^)]+)\)/g)].map((found) => found[1] ?? found[2]).filter((at) => at !== HOME);
    expect(asked).toEqual(expect.arrayContaining(["/logo-512.png", "/iphone-18-pro.png", "/privacy", "/badges/app-store.svg", "/badges/google-play.png", "/fonts/Figtree-Variable.woff2", "/favicon.ico"]));
    for (const at of [...asked, "/preview.jpg", "/logo-512.png"]) {
      expect(at, at).toMatch(/^\//);
      const answer = await fetch(base + at);
      expect(answer.status, at).toBe(200);
      expect((await answer.arrayBuffer()).byteLength, at).toBeGreaterThan(100);
    }
    expect(PAGE).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    // (the addresses of its own: the one it is known by, and the picture a link to it shows elsewhere)
    expect([...PAGE.matchAll(/https?:\/\/[^"' )]+/g)].map((found) => found[0])).toEqual([HOME, HOME, `${HOME}preview.jpg`]);
  });

  it("gives search engines one address to show: www. is sent to it, and every other page is noindex", async () => {
    expect(HOME).toBe("https://prosophic.com/");
    expect(PAGE).toContain(`<link rel="canonical" href="${HOME}">`);
    const home = await fetch(base);
    expect(home.headers.get("x-robots-tag")).toBeNull();
    // (asked for by name, as Cloudflare asks: fetch() will not send a Host of its own)
    const asWww = (at: string, method = "GET") =>
      new Promise<{ status?: number; location?: string }>((answered, failed) =>
        http
          .request(base + at, { method, headers: { Host: "www.prosophic.com" } }, (answer) => {
            answer.resume();
            answered({ status: answer.statusCode, location: answer.headers.location });
          })
          .on("error", failed)
          .end(),
      );
    for (const at of ["/", "/post/abc?x=1"]) expect(await asWww(at), at).toEqual({ status: 301, location: `https://prosophic.com${at}` });
    expect(await asWww("/waitlist", "POST")).toEqual({ status: 308, location: "https://prosophic.com/waitlist" });
    expect((await fetch(`${base}/privacy`)).headers.get("x-robots-tag")).toBe("noindex");
    expect((await fetch(`${base}/sw.js`)).headers.get("x-robots-tag")).toBe("noindex");
    const sitemap = await fetch(`${base}/sitemap.xml`);
    expect(sitemap.headers.get("content-type")).toContain("application/xml");
    expect([...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((found) => found[1])).toEqual([HOME]);
  });

  it("has a privacy page that says plainly what it collects: the waitlist's addresses, and nothing else", async () => {
    const answer = await fetch(`${base}/privacy`);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("set-cookie")).toBeNull();
    const page = await answer.text();
    expect(page).toContain("<h1>Privacy Policy</h1>");
    expect(page).toMatch(/<h2>What we collect<\/h2>\s*<p>Only the email address you give us if you join the waitlist/);
    expect(page).toContain("<h2>The waitlist</h2>");
    expect(page).toContain("Cloudflare");
    expect(page).toContain("contact@prosophic.com");
  });

  it("takes nothing else sent to it", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      const answer = await fetch(`${base}/api/posts`, { method, body: method === "DELETE" ? undefined : "{}" });
      expect(answer.status, method).toBe(503);
      expect(await answer.json()).toEqual({ error: "Prosophic is not open yet." });
    }
    expect((await fetch(`${base}/waitlist`, { method: "PUT", body: "email=a%40b.com" })).status).toBe(503);
  });

  describe("its waitlist", () => {
    // (each test from a place of its own, as Cloudflare says who is asking, so that one test's tries don't brake another's)
    let place = 0;
    let from = "";
    beforeEach(() => {
      from = `203.0.113.${++place}`;
    });
    const join = (fields: Record<string, string>, more: Record<string, string> = {}) =>
      fetch(`${base}/waitlist`, {
        method: "POST",
        redirect: "manual",
        headers: { Origin: base, "CF-Connecting-IP": from, ...more },
        body: new URLSearchParams(fields),
      });

    it("keeps an address once, with only the day it joined, and says so on the page", async () => {
      const answer = await join({ email: "  Reader@Example.org ", website: "" });
      expect(answer.status).toBe(303);
      expect(answer.headers.get("location")).toBe("/?joined");
      expect(kept()).toEqual([{ email: "reader@example.org", joined: new Date().toISOString().slice(0, 10) }]);
      const page = await (await fetch(`${base}/?joined`)).text();
      expect(page).toContain("<strong>You're on the list.</strong>");
      expect(page).not.toContain('<form class="waitlist"');
      // (the same address again: the same answer, so nobody learns who is on the list, and still kept once)
      expect((await join({ email: "READER@example.org" })).status).toBe(303);
      expect(kept()).toHaveLength(1);
    });

    it("answers the page's script in words it shows, and refuses what is not an address", async () => {
      const json = { Accept: "application/json" };
      expect(await (await join({ email: "second@example.net" }, json)).json()).toEqual({ joined: true });
      for (const [i, email] of ["", "nobody", "a@b", "two@@example.org", "x@example.org<script>", `${"a".repeat(250)}@example.org`].entries()) {
        from = `198.51.100.${i}`;
        const answer = await join({ email }, json);
        expect(answer.status, email).toBe(400);
        expect(await answer.json(), email).toEqual({ error: REFUSED.address });
      }
      expect(kept().map((one) => one.email)).toEqual(["reader@example.org", "second@example.net"]);
    });

    it("without the script, shows the page again with the refusal beside the form", async () => {
      const answer = await join({ email: "not an address" });
      expect(answer.status).toBe(400);
      const page = await answer.text();
      expect(page).toContain(`<span class="refused">${REFUSED.address}</span>`);
      expect(page).toContain('<form class="waitlist"');
    });

    it("keeps nothing from a program that fills in the field people cannot see, nor from another site, nor anything long", async () => {
      const before = kept().length;
      expect((await join({ email: "bot@example.com", website: "https://spam.example" })).status).toBe(303);
      expect((await join({ email: "elsewhere@example.com" }, { Origin: "https://another.example" })).status).toBe(403);
      expect((await join({ email: "long@example.com", more: "x".repeat(5000) })).status).toBe(413);
      expect(kept()).toHaveLength(before);
    });

    it("brakes one place that tries too often", async () => {
      for (let i = 0; i < 5; i++) expect((await join({ email: `try${i}@example.com` })).status).toBe(303);
      const answer = await join({ email: "sixth@example.com" }, { Accept: "application/json" });
      expect(answer.status).toBe(429);
      expect(await answer.json()).toEqual({ error: REFUSED.often });
      expect(kept().map((one) => one.email)).not.toContain("sixth@example.com");
    });
  });

  it("lets go of an old copy of the app's service worker, and asks search engines to keep only the page", async () => {
    const worker = await (await fetch(`${base}/sw.js`)).text();
    expect(worker).toContain("caches.delete");
    expect(worker).toContain("registration.unregister()");
    expect(await (await fetch(`${base}/robots.txt`)).text()).toBe("User-agent: *\nAllow: /\nSitemap: https://prosophic.com/sitemap.xml\n");
  });
});
