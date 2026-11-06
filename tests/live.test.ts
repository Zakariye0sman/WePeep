// The live site. With no mail server it cannot send a sign-in link, so it must not offer one: only a developer's
// machine shows the link on the page instead.
import { afterEach, describe, expect, it, vi } from "vitest";

import { devMailAllowed, emailSignInWorks, mailIsConfigured } from "@/lib/accounts/dev-mail";

import config from "../next.config";

afterEach(() => vi.unstubAllEnvs());

describe("signing in by an emailed link", () => {
  it("is offered on a live site only when there is a mail server to send the link", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EMAIL_SERVER_HOST", "");
    expect([mailIsConfigured(), emailSignInWorks(), devMailAllowed()]).toEqual([false, false, false]);
    vi.stubEnv("EMAIL_SERVER_HOST", "smtp.example.test");
    expect([mailIsConfigured(), emailSignInWorks(), devMailAllowed()]).toEqual([true, true, false]);
  });

  it("always works on a developer's machine, where the link is shown on the page when nothing can send it", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("EMAIL_SERVER_HOST", "");
    expect([emailSignInWorks(), devMailAllowed()]).toEqual([true, true]);
  });
});

describe("the site on the open internet", () => {
  const headersNow = async () => Object.fromEntries(((await config.headers!())[0]?.headers ?? []).map((header) => [header.key, header.value]));

  it("lives at its bare name: www is sent there, with the page that was asked for", async () => {
    // (everywhere, an old link to the Debate section, closed on 8 October 2026, goes Home; one to a step of setting up
    // that was taken out goes on to the steps there are (name, place, topics since 5 November 2026); one to Local,
    // renamed Discover on 14 October 2026, goes to the same page under its new address; and the pages made one on
    // 5 November 2026 go to theirs)
    const closed = [
      { source: "/debate", destination: "/", permanent: false },
      { source: "/welcome/how", destination: "/welcome/place", permanent: false },
      { source: "/local", destination: "/discover", permanent: true },
      { source: "/local/:place", destination: "/discover/:place", permanent: true },
      // (5 November 2026: Good news is its tag's page; "What's happening?" and the board are Requests)
      { source: "/good-news", destination: "/tag/goodnews", permanent: true },
      { source: "/ask", destination: "/requests#ask", permanent: true },
      { source: "/board", destination: "/requests#coverage", permanent: true },
      { source: "/flags", destination: "/transparency#record", permanent: true },
      { source: "/how-it-works", destination: "/help", permanent: true },
      { source: "/learn", destination: "/help#how-to-report", permanent: true },
      { source: "/rules", destination: "/help#rules", permanent: true },
      { source: "/welcome/profile", destination: "/welcome/place", permanent: false },
      { source: "/welcome/safety", destination: "/welcome/place", permanent: false },
      { source: "/welcome/labels", destination: "/welcome/place", permanent: false },
      { source: "/welcome/follow", destination: "/welcome/done", permanent: false },
      { source: "/you/scheduled", destination: "/outbox#scheduled", permanent: true },
      { source: "/you/history", destination: "/saved#watched", permanent: true },
      { source: "/u/:username/followers", destination: "/u/:username/follows?tab=followers", permanent: true },
      { source: "/u/:username/following", destination: "/u/:username/follows?tab=following", permanent: true },
      { source: "/events/:id/angles", destination: "/events/:id#angles", permanent: true },
      { source: "/post/:id/source", destination: "/post/:id?spread=1#spread", permanent: true },
      { source: "/discover/:place/reporters", destination: "/discover/:place?reporters=1#reporters", permanent: true },
      { source: "/you/find-friends", destination: "/search#people-you-know", permanent: true },
      { source: "/post/:id/insights", destination: "/you/dashboard?post=:id#insights", permanent: true },
      { source: "/notifications", has: [{ type: "query", key: "show", value: "mentions" }], destination: "/inbox?view=notifications&list=mentions", permanent: true },
      { source: "/notifications", destination: "/inbox?view=notifications", permanent: true },
      { source: "/messages", has: [{ type: "query", key: "box", value: "(?<box>requests|archived)" }], destination: "/inbox?view=:box", permanent: true },
      { source: "/messages", destination: "/inbox", permanent: true },
      { source: "/news", has: [{ type: "query", key: "read", value: "(?<read>[0-9a-f]{16})" }, { type: "query", key: "show", value: "score" }], destination: "/news/:read#reliability", permanent: true },
      { source: "/news", has: [{ type: "query", key: "read", value: "(?<read>[0-9a-f]{16})" }], destination: "/news/:read", permanent: true },
      { source: "/news", destination: "/", permanent: false },
    ];
    vi.stubEnv("AUTH_URL", "https://prosophic.com");
    expect(await config.redirects!()).toEqual([{ source: "/:path*", has: [{ type: "host", value: "www.prosophic.com" }], destination: "https://prosophic.com/:path*", permanent: true }, ...closed]);
    // on a developer's machine there is no other name to be sent from
    for (const local of ["http://localhost:3000", "http://127.0.0.1:3200", "", "not an address"]) {
      vi.stubEnv("AUTH_URL", local);
      expect(await config.redirects!(), local).toEqual(closed);
    }
  });

  it("tells browsers not to frame it, not to guess file types, and (when live) to come back by https only", async () => {
    vi.stubEnv("AUTH_URL", "https://prosophic.com");
    expect(await headersNow()).toMatchObject({ "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Strict-Transport-Security": "max-age=31536000" });
    // (every address but a post's card for other websites, /embed/<id>, which is made to be framed: tests/embed.test.ts)
    const rules = await config.headers!();
    expect(rules.map((rule) => rule.source)).toEqual(["/:path((?!embed/).*)"]);
    // (as Next.js itself matches an address to a rule)
    const { getPathMatch } = await import("next/dist/shared/lib/router/utils/path-match");
    const covered = getPathMatch(rules[0].source, { strict: true, removeUnnamedParams: true });
    for (const page of ["/", "/post/abc", "/u/ana", "/api/oembed", "/embedded"]) expect(Boolean(covered(page)), page).toBe(true);
    expect(covered("/embed/abc")).toBe(false);
    vi.stubEnv("AUTH_URL", "http://localhost:3000");
    const local = await headersNow();
    expect(local["X-Frame-Options"]).toBe("DENY");
    expect(local["Strict-Transport-Security"]).toBeUndefined();   // (a developer's machine is not https)
  });

  it("is run for the public from its own database, uploads and build, never the development ones", async () => {
    const { readFile } = await import("node:fs/promises");
    const script = await readFile("scripts/live.mjs", "utf8");
    expect(script).toContain('"-H", "127.0.0.1"');   // answers this computer only: the tunnel is the way in
    // (its settings, and the app preview's, are read in one place, which refuses the development and test databases)
    expect(script).toContain('from "./live-settings.mjs"');
    expect(await readFile("scripts/live-settings.mjs", "utf8")).toMatch(/prosophic_\(dev\|e2e\)[\s\S]{0,120}must not use the development or the test database/);
    // (the coming-soon page, on the same port while the site is not open, answers this computer only too)
    expect(await readFile("scripts/coming-soon.mjs", "utf8")).toContain('.listen(port, "127.0.0.1"');
    const ignored = await readFile(".gitignore", "utf8");
    for (const kept of ["/.next-live/", "/storage-live/", "/.postgres/", "*.db", ".env*"]) expect(ignored, kept).toContain(kept);
  });
});
