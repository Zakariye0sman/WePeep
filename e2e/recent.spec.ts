// What was built lately and had only been through unit tests, end to end in a real browser, against the real server and
// its background worker: the things that can only go wrong between the parts. Run on GitHub's machines
// (.github/workflows/screens.yml). People are fictional.
import { readFile } from "node:fs/promises";

import type { Browser, Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";

import { LOCK_KEY, THEME_KEY } from "../src/lib/site";
import { E2E_DATABASE_URL, expect, openedAsTheApp, signInAsNewPerson, test } from "./helpers";

/** Someone else, on their own phone. */
async function someoneElse(browser: Browser, page: Page, prefix: string) {
  const origin = new URL(page.url()).origin;
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 800 }, storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: "prosophic.cookie-notice", value: "2026-01-01" }] }] } });
  await openedAsTheApp(context);
  const other = await context.newPage();
  return { page: other, ...(await signInAsNewPerson(other, prefix)) };
}

async function database<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** A picture with broad patches of light and dark, a different pattern for each seed. */
function picture(seed: number, width = 640) {
  let state = seed * 7919 + 17;
  const patches = Buffer.from(Array.from({ length: 18 * 16 }, () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return (state >> 16) % 256;
  }));
  return sharp(patches, { raw: { width: 18, height: 16, channels: 1 } }).resize(width, Math.round((width * 3) / 4), { fit: "fill", kernel: "cubic" });
}
const asFile = async (image: ReturnType<typeof sharp>, name = "picture.jpg") => ({ name, mimeType: "image/jpeg", buffer: await image.jpeg({ quality: 88 }).toBuffer() });

type Upload = { name: string; mimeType: string; buffer: Buffer };

/** Writes a report in the editor. `as`: who it is for, as the editor's "Post as" says; `send`: its last button. */
async function write(page: Page, headline: string, options: { file?: Upload; as?: string; send?: string } = {}) {
  await page.goto("/new");
  await page.getByLabel("Headline").fill(headline);
  await page.getByLabel("What happened?").fill(`${headline}. It happened this morning.`);
  await page.getByLabel(/Where\?/).fill("Harbour Row");
  if (options.file) {
    await page.locator('input[type="file"]').setInputFiles(options.file);
    await page.getByRole("button", { name: "Upload without blurring" }).click();
    await expect(page.getByRole("button", { name: "Add a photo, video or PDF" })).toBeEnabled({ timeout: 120_000 });
  }
  if (options.as) await page.locator("[data-post-as] select").selectOption({ label: options.as });
  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByRole("button", { name: options.send ?? "Publish", exact: true }).click();
}

test("a news outlet's team: asked, joined, a report through the desk, and taken off", async ({ page, browser }) => {
  test.setTimeout(600_000);
  const outlet = await signInAsNewPerson(page, "gazette");
  await database((client) => client.query(`UPDATE "User" SET "reporterType" = 'OUTLET' WHERE username = $1`, [outlet.username]));
  const reporter = await someoneElse(browser, page, "stringer");
  const editor = await someoneElse(browser, page, "subeditor");
  const desk = `/you/team/${outlet.username}`;

  // the outlet asks them
  await page.goto(desk);
  await page.getByLabel("Their username").fill(reporter.username);
  await page.getByRole("button", { name: "Ask them to join" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Asked");
  await page.getByLabel("Their username").fill(editor.username);
  await page.locator('select[name="role"]').selectOption("EDITOR");
  await page.getByRole("button", { name: "Ask them to join" }).click();
  await expect(page.locator("[data-team-members]").getByText(editor.username.slice(0, 8))).toBeVisible();

  // nothing until they say yes
  await reporter.page.goto(desk);
  await expect(reporter.page.getByRole("heading", { name: "Nothing at this address" })).toBeVisible();
  for (const person of [reporter, editor]) {
    await person.page.goto("/you/team");
    await person.page.getByRole("button", { name: "Join" }).click();
    await expect(person.page.getByRole("link", { name: new RegExp(outlet.username) })).toBeVisible();
  }

  // a reporter's report goes to the desk, and is not published
  const headline = "The harbour wall gave way at dawn";
  await write(reporter.page, headline, { as: `@${outlet.username}, for its editors`, send: "Send to the editors" });
  await expect(reporter.page.getByRole("heading", { name: "Your reports" })).toBeVisible();
  await expect(reporter.page.getByText("Waiting for an editor")).toBeVisible();
  await page.goto(`/u/${outlet.username}`);
  await expect(page.getByRole("main").getByText(headline)).toHaveCount(0);

  // an editor publishes it, in the outlet's name
  await editor.page.goto(desk);
  await expect(editor.page.locator("[data-team-desk]").getByText(headline)).toBeVisible();
  await editor.page.getByRole("button", { name: "Publish in the outlet's name" }).click();
  await expect(editor.page.locator("[data-team-desk]").getByText("Nothing waiting.")).toBeVisible();
  await page.goto(`/u/${outlet.username}`);
  await expect(page.getByRole("main").getByRole("heading", { name: headline }).first()).toBeVisible();
  await expect(page.getByRole("main").getByText(editor.username)).toHaveCount(0);   // (readers see only the outlet)

  // and the team can see who did it, though a reporter cannot
  await editor.page.goto(desk);
  await expect(editor.page.locator("[data-team-log]").getByText("published")).toBeVisible();
  await reporter.page.goto(desk);
  await expect(reporter.page.locator("[data-team-log]")).toHaveCount(0);
  await expect(reporter.page.getByText("Published")).toBeVisible();

  // an editor can choose the outlet in the editor, where it is never anonymous
  await editor.page.goto("/new");
  await editor.page.getByLabel("What happened?").fill("A note for the outlet.");
  await editor.page.locator("[data-post-as] select").selectOption({ label: `@${outlet.username}` });
  await expect(editor.page.getByText("A post for an outlet is in its name, and is never anonymous.")).toBeVisible();
  await expect(editor.page.getByRole("checkbox", { name: /Anonymous source/ })).toHaveCount(0);

  // taken off the team, it ends at once
  await page.goto(desk);
  await page.locator("[data-team-members] li").filter({ hasText: editor.username.slice(0, 8) }).getByRole("button", { name: "Take off the team" }).click();
  await expect(page.locator("[data-team-members] li").filter({ hasText: editor.username.slice(0, 8) })).toHaveCount(0);
  await editor.page.goto(desk);
  await expect(editor.page.getByRole("heading", { name: "Nothing at this address" })).toBeVisible();
});

// (a page that calls notFound() reaches the browser without what runs before a page is drawn: components/shell/boot-again.tsx)
test("a dead link is still the app: its tabs, the chosen look, and the app lock", async ({ page }) => {
  const gone = "/post/there-was-a-report-here";
  expect((await page.goto(gone))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Nothing at this address" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-app", "1");
  await expect(page.getByRole("navigation", { name: "App" })).toBeVisible();

  await page.evaluate(({ lock, theme }) => {
    localStorage.setItem(lock, JSON.stringify({ salt: "", hash: "" }));
    localStorage.setItem(theme, "dark");
  }, { lock: LOCK_KEY, theme: THEME_KEY });
  // (opened afresh: a page read again straight after, in the same visit, is left unlocked on purpose)
  const reopened = await page.context().newPage();
  await reopened.goto(gone);
  await expect(reopened.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(reopened.locator("html")).toHaveAttribute("data-locked", "1");
  await expect(reopened.locator("[data-lock-screen]")).toBeVisible();
  await expect(reopened.getByRole("heading", { name: "Nothing at this address" })).toBeHidden();
});

test("comments open over the feed in a sheet, with the post in sight above it, and go to nearly full height", async ({ page }) => {
  const { username } = await signInAsNewPerson(page, "neighbour");
  const headline = "The bakery on Mill Street opened again";
  await write(page, headline);
  await expect(page.getByRole("heading", { level: 1, name: headline })).toBeVisible();
  await page.goto(`/u/${username}`);
  const card = page.getByRole("main").locator("article").filter({ hasText: headline }).first();
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);   // (until its scripts have started it is a plain link to the post)
  await card.getByRole("link", { name: "Comments", exact: true }).click();

  // the feed stays, with the post above the sheet
  const sheet = page.getByRole("dialog", { name: /^Comments/ });
  await expect(sheet).toHaveAttribute("data-sheet", "part");
  await expect(page).toHaveURL(new RegExp(`/u/${username}$`));
  await expect.poll(async () => ((await card.boundingBox())?.y ?? 9999) + 40 < ((await sheet.boundingBox())?.y ?? 0)).toBe(true);

  // written in the sheet, as on a clip, and it goes up
  await sheet.getByLabel("Your comment").fill("Is it open on Sundays?");
  await sheet.getByRole("button", { name: "Post", exact: true }).click();
  await expect(sheet.locator("[data-comment]").filter({ hasText: "Is it open on Sundays?" })).toBeVisible();
  await sheet.getByRole("button", { name: "Show the comments full height" }).click();
  await expect(sheet).toHaveAttribute("data-sheet", "full");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/u/${username}$`));
});

test("saving a copy: the reporter always can, others when allowed, with the credit burnt in", async ({ page, browser }) => {
  test.setTimeout(480_000);
  const reporter = await signInAsNewPerson(page, "keeper");
  await write(page, "The tide came over the sea wall", { file: await asFile(picture(3)) });
  await expect(page.getByRole("heading", { level: 1, name: "The tide came over the sea wall" })).toBeVisible();
  const post = new URL(page.url()).pathname;
  const id = post.split("/").pop();

  await page.getByRole("main").getByRole("button", { name: "More", exact: true }).first().click();
  const saving = page.waitForEvent("download", { timeout: 120_000 });
  await page.getByRole("button", { name: "Save a copy" }).click();
  const saved = await saving;
  expect(saved.suggestedFilename()).toBe(`prosophic-${id}.jpg`);
  const copy = await readFile(await saved.path());
  const seen = await sharp(copy).metadata();
  expect(seen.format).toBe("jpeg");
  expect(seen.exif).toBeUndefined();
  // (the strip along its foot: darker than the same stretch of the picture posted)
  const foot = async (file: Buffer) => {
    const { width, height } = await sharp(file).metadata();
    const cut = await sharp(file).extract({ left: 0, top: height! - 24, width: width!, height: 24 }).greyscale().png().toBuffer();
    return (await sharp(cut).stats()).channels[0];
  };
  expect((await foot(copy)).max).toBeGreaterThan(200);   // (white letters)
  expect((await foot(copy)).mean).toBeLessThan(90);      // (on a dark strip)

  // someone else cannot, until the reporter says so
  const reader = await someoneElse(browser, page, "reader");
  await reader.page.goto(post);
  await reader.page.getByRole("main").getByRole("button", { name: "More", exact: true }).first().click();
  await expect(reader.page.getByRole("button", { name: "Save a copy" })).toHaveCount(0);
  expect((await reader.page.request.get(`${post}/copy`)).status()).toBe(403);
  await page.goto("/settings#settings-privacy");
  await page.getByRole("checkbox", { name: "Let people save a copy of my footage" }).check();
  await page.getByRole("button", { name: "Save privacy" }).click();
  await expect(page.locator("[data-settings-part]", { has: page.locator("#settings-privacy") }).getByRole("status")).toContainText(/Saved/);
  await reader.page.reload();
  await reader.page.getByRole("main").getByRole("button", { name: "More", exact: true }).first().click();
  await expect(reader.page.getByRole("button", { name: "Save a copy" })).toBeVisible();
  const answer = await reader.page.request.get(`${post}/copy`);
  expect([answer.status(), answer.headers()["content-type"]]).toEqual([200, "image/jpeg"]);
  expect(reporter.username).toBeTruthy();
});

test("a large file goes up in parts, rides out a lost part, and arrives whole", async ({ page }) => {
  test.setTimeout(480_000);
  const me = await signInAsNewPerson(page, "uploader");
  // (noise does not shrink: a real picture over the size that goes in parts)
  const buffer = await sharp({ create: { width: 2000, height: 2000, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).png({ compressionLevel: 0 }).toBuffer();
  expect(buffer.length).toBeGreaterThan(8 * 1024 * 1024);
  const sent: string[] = [];
  let lost = 0;
  await page.route("**/api/media/parts?*", async (route) => {
    const asked = new URL(route.request().url());
    if (route.request().method() === "PUT") {
      // (the signal goes as the second part leaves, and comes back)
      if (asked.searchParams.get("n") === "1" && lost < 2) {
        lost += 1;
        return route.abort("internetdisconnected");
      }
      sent.push(asked.searchParams.get("n")!);
    }
    return route.continue();
  });
  await write(page, "The whole of the flood line, in one picture", { file: { name: "flood-line.png", mimeType: "image/png", buffer } });
  await expect(page.getByRole("heading", { level: 1, name: "The whole of the flood line, in one picture" })).toBeVisible({ timeout: 120_000 });
  expect(lost).toBe(2);
  expect(sent).toEqual(["0", "1", "2"].slice(0, sent.length));
  expect(sent.length).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole("main").locator("img").first()).toBeVisible();
  // (its parts have gone, and it is stored once)
  const { parts, files } = await database(async (client) => {
    const where = `(SELECT id FROM "User" WHERE username = $1)`;
    return {
      parts: Number((await client.query(`SELECT count(*) FROM "PartialUpload" WHERE "uploaderId" = ${where}`, [me.username])).rows[0].count),
      files: Number((await client.query(`SELECT count(*) FROM "MediaAsset" WHERE "uploaderId" = ${where} AND status = 'READY'`, [me.username])).rows[0].count),
    };
  });
  expect({ parts, files }).toEqual({ parts: 0, files: 1 });
});

test("a near copy waits for a moderator, and only then does the post credit the first", async ({ page, browser }) => {
  test.setTimeout(480_000);
  const first = await signInAsNewPerson(page, "original");
  await write(page, "Smoke over the old mill", { file: await asFile(picture(11)) });
  await expect(page.getByRole("heading", { level: 1, name: "Smoke over the old mill" })).toBeVisible();

  const later = await someoneElse(browser, page, "reposter");
  await write(later.page, "Look at this smoke", { file: await asFile(picture(11, 420).blur(0.4)) });
  await expect(later.page.getByRole("heading", { level: 1, name: "Look at this smoke" })).toBeVisible();
  const copied = new URL(later.page.url()).pathname;
  // (nothing shows on the post from a likeness alone)
  await expect(later.page.getByText("Footage first posted by")).toHaveCount(0);

  const moderator = await someoneElse(browser, page, "moderator");
  await database((client) => client.query(`UPDATE "User" SET role = 'MODERATOR' WHERE username = $1`, [moderator.username]));
  // (the background worker gets to it shortly)
  await expect(async () => {
    await moderator.page.goto("/moderation");
    await expect(moderator.page.locator("[data-near-copy]")).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 120_000 });
  const pair = moderator.page.locator("[data-near-copy]");
  await expect(pair.getByText("Smoke over the old mill")).toBeVisible();
  await expect(pair.getByText(first.username)).toHaveCount(0);   // (who posted them does not decide this)
  await pair.getByRole("button", { name: "The same footage" }).click();
  await expect(moderator.page.locator("[data-near-copy]")).toHaveCount(0);

  await later.page.goto(copied);
  await expect(later.page.getByText("Footage first posted by").first()).toContainText(first.username);
  await later.page.goto("/notifications");
  await expect(later.page.getByRole("main").getByText(/posted this footage first/)).toBeVisible();
});

test("asking the people nearby, and the check-in timer", async ({ page, browser }) => {
  test.setTimeout(360_000);
  const me = await signInAsNewPerson(page, "asker", { place: "Harbour Row" });

  await page.goto("/requests");
  await page.getByLabel("Your question").fill("Why are there so many sirens on the high street?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Why are there so many sirens on the high street?" })).toBeVisible();
  await page.goto("/?tab=nearby");
  await expect(page.locator("[data-asking]").first()).toHaveText("Someone asks");
  await page.goto("/?tab=breaking");
  await expect(page.getByRole("main").getByText("Why are there so many sirens")).toHaveCount(0);

  // the timer needs someone to tell
  await page.goto("/you");
  await page.locator("[data-check-in] summary").click();
  await page.getByRole("button", { name: "Start the timer" }).click();
  await expect(page.locator("[data-check-in]").getByRole("alert")).toContainText("Add an emergency contact first");

  const friend = await someoneElse(browser, page, "friend");
  await database((client) => client.query(`INSERT INTO "EmergencyContact" ("userId", "contactId") SELECT a.id, b.id FROM "User" a, "User" b WHERE a.username = $1 AND b.username = $2`, [me.username, friend.username]));
  await page.goto("/you");
  await page.locator("[data-check-in] summary").click();
  await page.locator("[data-check-in]").getByRole("combobox").selectOption("30");
  await page.getByLabel("Where you are going (optional)").fill("the old mill on Quay Road");
  await page.getByRole("button", { name: "Start the timer" }).click();
  await expect(page.locator("[data-check-in]").getByText(/Check in before/)).toBeVisible();
  await expect(page.locator("[data-check-in]").getByText(/UTC/)).toHaveCount(0);   // (by the phone's own clock)
  await page.getByRole("button", { name: "I'm safe" }).click();
  await expect(page.getByRole("button", { name: "I'm safe" })).toHaveCount(0);
  await page.locator("[data-check-in] summary").click();
  await expect(page.getByRole("button", { name: "Start the timer" })).toBeVisible();
});

test("someone too young is turned away, with nothing kept and no second try", async ({ page }) => {
  test.setTimeout(180_000);
  const { email } = await signInAsNewPerson(page, "child", { born: new Date().getUTCFullYear() - 10 });
  await expect(page.getByRole("heading", { name: "You cannot join Prosophic yet" })).toBeVisible();
  expect(await database(async (client) => (await client.query(`SELECT 1 FROM "User" WHERE email = $1`, [email])).rowCount)).toBe(0);
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.locator("#dev-signin-link").click();
  await expect(page.getByRole("heading", { name: "You cannot join Prosophic yet" })).toBeVisible();
});

test("a teen's account waits for a parent, who can then set limits, and the panic button stays in reach", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await signInAsNewPerson(page, "teen", { born: new Date().getUTCFullYear() - 15 });
  await expect(page.getByRole("heading", { name: "Ask a parent" })).toBeVisible();
  const code = (await page.locator("[data-parent-code]").textContent())!;

  // until then the account can do nothing
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Ask a parent" })).toBeVisible();

  const parent = await someoneElse(browser, page, "parent");
  await parent.page.goto("/you/family");
  await parent.page.getByLabel("Their code").fill(code);
  await parent.page.getByRole("button", { name: "Agree", exact: true }).click();
  await expect(parent.page.getByRole("main").getByRole("status")).toContainText("You now supervise");

  // the strongest settings, and they cannot be changed
  await page.goto("/settings#settings-privacy");
  await expect(page.getByRole("checkbox", { name: "Let people find me by searching for my name" })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Let people find me by searching for my name" })).toBeDisabled();
  await expect(page.locator("html")).toHaveAttribute("data-teen", "1");
  await page.goto("/you/family");
  await expect(page.getByRole("main")).toContainText(parent.username);

  // the parent sets a limit; with it reached, the app closes
  await parent.page.goto("/you/family");
  await parent.page.getByRole("main").getByRole("link", { name: /today/ }).click();
  await parent.page.getByLabel("A day").selectOption("30");
  await parent.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(parent.page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await database((client) => client.query(`INSERT INTO "TeenTime" ("userId", "day", "minutes", "updatedAt") SELECT s."teenId", to_char(now() AT TIME ZONE COALESCE(s.zone, 'America/Chicago'), 'YYYY-MM-DD'), 30, now() FROM "Supervision" s WHERE s."dailyMinutes" = 30 AND s."parentId" = (SELECT id FROM "User" WHERE username = $1)`, [parent.username]));
  await page.goto("/");
  await expect(page.locator("[data-teen-stop]")).toContainText("your time for today");

  // ...but never the screen with the panic button on it
  await page.goto("/you");
  await expect(page.locator("[data-panic]")).toBeVisible();
  await expect(page.locator("[data-teen-stop]")).toHaveCount(0);
});

test("thanking a reporter tells them, without a word being written", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await signInAsNewPerson(page, "thanked");
  await write(page, "The ferry is running again");
  await expect(page.getByRole("heading", { level: 1, name: "The ferry is running again" })).toBeVisible();
  const post = new URL(page.url()).pathname;
  const reader = await someoneElse(browser, page, "grateful");
  await reader.page.goto(post);
  await reader.page.getByRole("button", { name: "Thank the reporter" }).click();
  await expect(reader.page.getByRole("button", { name: "Thanked" })).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByRole("main").getByText(/thanked/i).first()).toBeVisible();
});
