// Every screen, in a real browser at phone width, as someone signed in: the check that none of them can get from unit
// tests. Each must open without a crash, a server error or React disagreeing with the server, and must not scroll
// sideways. A picture of each is kept (test-results/screens) to be looked at. It goes through all of them before it
// fails, so that one run says everything that is wrong. Run on GitHub's machines (.github/workflows/screens.yml, with
// the demo data): it is too heavy for the owner's computer. On Windows, `E2E_SEED=1 npx playwright test e2e/screens.spec.ts`.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";
import pg from "pg";

import { E2E_DATABASE_URL, expect, signInAsNewPerson, test } from "./helpers";

const SHOTS = path.join("test-results", "screens");
/** What in the browser's console means something is wrong with the page itself. Anything else is written down for reading. */
const BROKEN = /hydrat|did not match|Minified React|Unhandled|TypeError|ReferenceError|Maximum update depth/i;
/** A screen that broke (app/error.tsx), or the framework's own message when even that could not be shown. */
const CRASHED = /This screen did not load|This page couldn.t load|Application error/i;

test("every screen opens, at phone width, without anything breaking", async ({ page }) => {
  test.setTimeout(2_400_000);
  mkdirSync(SHOTS, { recursive: true });
  const problems: string[] = [];
  const noted: string[] = [];
  let at = "";
  page.on("pageerror", (error) => problems.push(`${at}: uncaught ${error.message.slice(0, 300)}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text().slice(0, 300);
    (BROKEN.test(text) ? problems : noted).push(`${at}: ${text}`);
  });

  const me = await signInAsNewPerson(page, "viewer", { place: "Ashby Vale" });
  // (someone who sees everything there is to see: a moderator, at an outlet with a report at its desk)
  const database = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await database.connect();
  const one = async (sql: string, ...values: unknown[]) => (await database.query(sql, values)).rows[0] as Record<string, string> | undefined;
  const mine = (await one(`SELECT id FROM "User" WHERE username = $1`, me.username))!.id;
  await database.query(`UPDATE "User" SET role = 'MODERATOR', "reporterType" = 'OUTLET' WHERE id = $1`, [mine]);
  const shown = await one(`SELECT p.id, p."locationId" FROM "Post" p WHERE p."parentId" IS NULL AND p."removedAt" IS NULL AND p.anonymous = false ORDER BY p."createdAt" DESC LIMIT 1`);
  const reporter = await one(`SELECT id, username FROM "User" WHERE id <> $1 AND username IS NOT NULL ORDER BY "createdAt" LIMIT 1`, mine);
  const event = await one(`SELECT id FROM "Incident" ORDER BY "createdAt" DESC LIMIT 1`);
  const place = await one(`SELECT slug FROM "Location" ORDER BY name LIMIT 1`);
  const community = await one(`SELECT slug FROM "Community" LIMIT 1`).catch(() => undefined);
  if (reporter) {
    await database.query(`INSERT INTO "TeamMember" ("outletId", "userId", role, "acceptedAt") VALUES ($1, $2, 'REPORTER', now())`, [mine, reporter.id]);
    await database.query(`INSERT INTO "TeamSubmission" (id, "outletId", "reporterId", payload, "mediaIds") VALUES ($1, $2, $3, $4, '{}')`, [randomUUID(), mine, reporter.id, JSON.stringify({ headline: "The ferry stopped at Fenwick", body: "It stopped at four." })]);
  }
  await database.end();
  // (a post of their own, for what only its author sees)
  const posted = await page.request.post("/api/posts", { data: { clientId: randomUUID(), post: { type: "REPORT", headline: "The market hall reopened", body: "The market hall reopened this morning after the repairs.", place: "Ashby Vale", mediaIds: [], links: [], claims: [] } } });
  expect(posted.status(), await posted.text()).toBe(201);
  const own = ((await posted.json()) as { id: string }).id;

  const addresses = [
    // reading
    "/", "/?tab=nearby", "/?tab=following", "/?tab=breaking", "/discover", "/clips", "/search?q=market", "/briefing", "/good-news", "/learn", "/transparency",
    "/rules", "/flags", "/board", "/communities", "/how-it-works", "/privacy", "/terms", "/cookies",
    // acting
    "/ask", "/new", "/capture", "/capture/sound", "/outbox", "/saved", "/notifications", "/messages",
    // their own
    "/you", "/settings", "/you/history", "/you/dashboard", "/you/channel", "/you/find-friends", "/you/scheduled", "/you/team", `/you/team/${me.username}`,
    `/u/${me.username}`, `/post/${own}`, `/post/${own}/edit`, `/post/${own}/insights`,
    // for those who keep the site
    "/moderation", "/verify",
    // what the demo data holds
    ...(shown ? [`/post/${shown.id}`, `/post/${shown.id}/source`, `/post/${shown.id}/complaint`, `/new?replyTo=${shown.id}`] : []),
    ...(reporter ? [`/u/${reporter.username}`, `/u/${reporter.username}/channel`] : []),
    ...(event ? [`/events/${event.id}`] : []),
    ...(place ? [`/discover/${place.slug}`, `/discover/${place.slug}/reporters`] : []),
    ...(community ? [`/c/${community.slug}`] : []),
  ];

  for (const [index, address] of addresses.entries()) {
    at = address;
    try {
      await look(page, address, `${String(index + 1).padStart(2, "0")}-${address.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60) || "home"}`, problems);
    } catch (error) {
      problems.push(`${address}: could not be opened: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
    }
  }

  writeFileSync(path.join(SHOTS, "console.txt"), noted.join("\n"));
  writeFileSync(path.join(SHOTS, "problems.txt"), problems.join("\n"));
  expect(problems, problems.join("\n")).toEqual([]);
});

/** Opens one screen, and notes what is wrong with it. */
async function look(page: Page, address: string, name: string, problems: string[]) {
  const answer = await page.goto(address, { timeout: 180_000 });
  const status = answer?.status() ?? 0;
  if (status >= 400) problems.push(`${address}: answered ${status}`);
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);   // (a map or a feed that keeps talking is not a fault)
  const body = (await page.locator("body").innerText().catch(() => "")).slice(0, 2000);
  if (CRASHED.test(body)) problems.push(`${address}: shows its error screen`);
  const wider = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (wider > 1) problems.push(`${address}: scrolls sideways by ${wider} pixels at phone width`);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true, timeout: 60_000 }).catch(() => undefined);
}
