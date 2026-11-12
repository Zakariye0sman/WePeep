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

import { THEME_KEY } from "../src/lib/site";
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

  // (the longest name there can be: one word that has to fit wherever a name is shown)
  const me = await signInAsNewPerson(page, "viewer_with_a_very_long_name", { place: "Ashby Vale" });
  // (someone who sees everything there is to see: a moderator, at an outlet with a report at its desk)
  const database = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await database.connect();
  const one = async (sql: string, ...values: unknown[]) => (await database.query(sql, values)).rows[0] as Record<string, string> | undefined;
  const mine = (await one(`SELECT id FROM "User" WHERE username = $1`, me.username))!.id;
  await database.query(`UPDATE "User" SET role = 'MODERATOR', "reporterType" = 'OUTLET' WHERE id = $1`, [mine]);
  const shown = await one(`SELECT p.id, p."locationId" FROM "Post" p WHERE p."parentId" IS NULL AND p."removedAt" IS NULL AND p.anonymous = false ORDER BY p."createdAt" DESC LIMIT 1`);
  const reporter = await one(`SELECT id, username FROM "User" WHERE id <> $1 AND username IS NOT NULL ORDER BY "createdAt" LIMIT 1`, mine);
  const place = await one(`SELECT id, slug FROM "Location" WHERE slug = 'ashby-vale'`);
  // (the demo data has no events or communities: one of each kind of event, with what each page shows)
  const events = { plain: randomUUID(), serious: randomUUID(), memorial: randomUUID() };
  for (const [kind, id] of Object.entries(events)) {
    await database.query(`INSERT INTO "Incident" (id, title, "locationId", serious, memorial) VALUES ($1, $2, $3, $4, $5)`, [id, `Harbour wall collapse (${kind})`, place?.id ?? null, kind === "serious", kind === "memorial"]);
    for (const note of ["KNOWN", "UNKNOWN", "SUPPORT", "OUTCOME"]) {
      await database.query(`INSERT INTO "IncidentNote" (id, "incidentId", kind, text, "authorId") VALUES ($1, $2, $3, $4, $5)`, [randomUUID(), id, note, `A note of the kind ${note}.`, mine]);
    }
  }
  if (shown) await database.query(`UPDATE "Post" SET "incidentId" = $1 WHERE id = $2`, [events.plain, shown.id]);
  await database.query(`INSERT INTO "Community" (id, slug, name, about) VALUES ($1, 'ashby-neighbours', 'Ashby neighbours', 'News from round here.')`, [randomUUID()]);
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
    "/", "/?tab=following", "/?tab=breaking", "/discover", "/discover?view=list", "/clips", "/search", "/search?q=market", "/briefing", "/tag/goodnews", "/help", "/transparency",
    "/requests", "/communities", "/privacy", "/terms", "/cookies",
    // acting
    "/new", "/capture", "/capture/sound", "/outbox", "/saved", "/inbox", "/inbox?view=notifications",
    // their own
    "/you", "/settings", "/settings#settings-safety", "/settings#settings-privacy", "/settings#settings-muted", "/you/dashboard", "/you/team", `/you/team/${me.username}`,
    `/u/${me.username}`, `/post/${own}`, `/post/${own}/edit`, `/you/dashboard?post=${own}`,
    // for those who keep the site
    "/moderation", "/verify",
    // what the demo data holds
    ...(shown ? [`/post/${shown.id}`, `/post/${shown.id}?spread=1`, `/post/${shown.id}/complaint`, `/new?replyTo=${shown.id}`] : []),
    ...(reporter ? [`/u/${reporter.username}`] : []),
    ...Object.values(events).map((id) => `/events/${id}`),
    ...(place ? [`/discover/${place.slug}`, `/discover/${place.slug}?reporters=1`] : []),
    "/c/ashby-neighbours",
  ];

  for (const [index, address] of addresses.entries()) {
    at = address;
    try {
      await look(page, address, `${String(index + 1).padStart(2, "0")}-${address.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60) || "home"}`, problems);
    } catch (error) {
      problems.push(`${address}: could not be opened: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
    }
  }

  // the comments' sheet over the feed, which has no address of its own
  at = "/ (the comments' sheet)";
  try {
    await page.goto("/");
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);   // (until its scripts have started it is a plain link to the post)
    await page.getByRole("main").getByRole("link", { name: "Comments", exact: true }).first().click();
    await expect(page.getByRole("dialog", { name: /^Comments/ })).toBeVisible();
    await page.waitForTimeout(800);   // (the sheet has risen and the post come up above it)
    await page.screenshot({ path: path.join(SHOTS, `${addresses.length + 1}-home-comments.png`), timeout: 60_000 });
  } catch (error) {
    problems.push(`${at}: could not be opened: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
  }

  // what official bodies are saying, from the feeds themselves, whatever they say today
  at = "/discover (official)";
  try {
    await page.goto("/discover");
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    await page.getByRole("button", { name: /^Official/ }).click({ timeout: 60_000 });
    await expect(page.getByRole("region", { name: "Official" }).getByText("call 911")).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOTS, `${addresses.length + 3}-official.png`), timeout: 60_000 });
  } catch (error) {
    problems.push(`${at}: could not be opened: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
  }

  // the menu on a post's own page, which holds what used to be a row of buttons under it
  at = "/post (its menu)";
  try {
    await page.goto(`/post/${shown?.id ?? own}`);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    await page.getByRole("main").getByRole("button", { name: "More", exact: true }).first().click();
    await expect(page.getByRole("link", { name: "Report this post" })).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `${addresses.length + 2}-post-menu.png`), timeout: 60_000 });
  } catch (error) {
    problems.push(`${at}: could not be opened: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
  }

  // the feed going on as it is scrolled (components/feed/more-posts.tsx): more posts than a page holds (copies of their own
  // post, older than it), and the next page coming in under the first as its end comes near
  at = "/ (the next page, scrolled to)";
  try {
    const more = new pg.Client({ connectionString: E2E_DATABASE_URL });
    await more.connect();
    await more.query(`CREATE TEMP TABLE copied AS SELECT * FROM "Post" WITH NO DATA`);
    for (let copy = 1; copy <= 24; copy += 1) {
      await more.query(`INSERT INTO copied SELECT * FROM "Post" WHERE id = $1`, [own]);
      await more.query(`UPDATE copied SET id = $1, "clientId" = NULL, headline = $2, "createdAt" = now() - make_interval(mins => $3::int)`, [randomUUID(), `An older report, ${copy}`, 60 + copy]);
      await more.query(`INSERT INTO "Post" SELECT * FROM copied`);
      await more.query(`DELETE FROM copied`);
    }
    await more.end();
    await page.goto("/?tab=breaking");
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    await page.mouse.wheel(0, 20_000);
    await expect(page.locator("[data-more-page]").first().locator("article").first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `${addresses.length + 4}-home-next-page.png`), timeout: 60_000 });
  } catch (error) {
    problems.push(`${at}: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
  }

  writeFileSync(path.join(SHOTS, "console.txt"), noted.join("\n"));
  writeFileSync(path.join(SHOTS, "problems.txt"), problems.join("\n"));
  expect(problems, problems.join("\n")).toEqual([]);
});

// The website, for someone who has not signed in: what most people meet first, on a phone, on a computer, and in the dark.
test.describe("the website", () => {
  test.use({ asApp: false });

  test("opens for someone signed out, at each size, and in dark mode", async ({ page }) => {
    test.setTimeout(900_000);
    mkdirSync(SHOTS, { recursive: true });
    const problems: string[] = [];
    let at = "";
    page.on("pageerror", (error) => problems.push(`${at}: uncaught ${error.message.slice(0, 300)}`));
    page.on("console", (message) => {
      if (message.type() === "error" && BROKEN.test(message.text())) problems.push(`${at}: ${message.text().slice(0, 300)}`);
    });
    const database = new pg.Client({ connectionString: E2E_DATABASE_URL });
    await database.connect();
    const shown = (await database.query(`SELECT id FROM "Post" WHERE "parentId" IS NULL AND "removedAt" IS NULL AND anonymous = false ORDER BY "createdAt" DESC LIMIT 1`)).rows[0] as { id: string } | undefined;
    await database.end();
    const addresses = ["/", "/discover", "/clips", "/search?q=market", "/help", "/tag/goodnews", "/transparency", "/privacy", "/ask", "/signin", ...(shown ? [`/post/${shown.id}`] : [])];
    for (const [mode, width] of [["phone", 390], ["computer", 1280], ["dark", 390]] as const) {
      await page.setViewportSize({ width, height: 800 });
      // (dark is a look a person chooses with the button in the bar: what their device is set to does not bring it)
      if (mode === "dark") await page.evaluate((key) => localStorage.setItem(key, "dark"), THEME_KEY);
      for (const [index, address] of addresses.entries()) {
        at = `${mode} ${address}`;
        if (mode === "dark" && index > 4) break;
        try {
          await look(page, address, `w-${mode}-${String(index + 1).padStart(2, "0")}-${address.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40) || "home"}`, problems);
          if (mode === "dark" && (await page.locator("html").getAttribute("data-theme")) !== "dark") problems.push(`${at}: is not in the dark look`);
        } catch (error) {
          problems.push(`${at}: could not be opened: ${error instanceof Error ? error.message.split("\n")[0] : error}`);
        }
      }
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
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
