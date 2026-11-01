// Prosophic as an installed app, in a real browser: every page says how to install it, the service worker starts, and
// with no connection the "You're offline" page is shown instead of the browser's error. Opened as the installed app
// it looks like an app (tabs, a top bar with the screen's name and a back arrow, a "You" screen), and in a browser tab
// like the website it is.
import pg from "pg";
import sharp from "sharp";

import { E2E_DATABASE_URL, expect, openedAsTheApp, signInAsNewPerson, test } from "./helpers";

// (the first three start in a browser tab, on the website: the others are in the app, as every test is unless it says)
test.describe("starting on the website", () => {
  test.use({ asApp: false });

test("the site can be installed as an app, and says so plainly when there is no connection", async ({ page, context }) => {
  await page.goto("/");
  // the website leads to the app, and says so once: "Get the app" in the bar, on a phone's screen too
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Get the app" })).toHaveCount(1);
  // Home says each thing once: Local and Clips are in the menu, not tabs here as well, and nothing explains the tabs
  await expect(page.getByRole("navigation", { name: "Feeds" }).getByRole("link").filter({ visible: true })).toHaveText(["Breaking", "Most corroborated"]);
  await expect(page.getByText("How ranking works")).toHaveCount(0);
  await page.getByRole("banner").getByRole("link", { name: "Get the app" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Get the Prosophic app" })).toBeVisible();
  // the icon a browser tab shows, by the name browsers ask for
  const favicon = await page.request.get("/favicon.ico");
  expect([favicon.status(), (await favicon.body()).subarray(0, 4).toString("hex")]).toEqual([200, "00000100"]);

  // what a phone reads before it offers to install: the manifest, and icons that are really there
  // (after moving between pages the same link can be in the page twice for a moment: the first is the one read)
  const href = await page.locator('link[rel="manifest"]').first().getAttribute("href");
  const manifest = (await (await page.request.get(href!)).json()) as { name: string; display: string; icons: { src: string }[]; share_target: { action: string } };
  expect([manifest.name, manifest.display, manifest.share_target.action]).toEqual(["Prosophic", "standalone", "/new"]);
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).status(), icon.src).toBe(200);
  const homeScreenIcon = await page.locator('link[rel="apple-touch-icon"]').first().getAttribute("href");
  expect((await page.request.get(homeScreenIcon!)).status()).toBe(200);
  // no Android app yet: the site vouches for none
  expect(await (await page.request.get("/.well-known/assetlinks.json")).json()).toEqual([]);

  // the service worker takes charge of the page, then the connection goes
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.goto("/discover").catch(() => undefined);
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();

  // ...and comes back: the page asked for loads by itself (the offline page asks the site every few seconds)
  await context.setOffline(false);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/discover");
});

test("a look someone chose is still there when the page is loaded again", async ({ page }) => {
  // (it was not, once: the script that applies it before the page is drawn reached the page as broken code)
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("opened as the installed app it has an app's tabs and top bar, and none of the website's links or footer", async ({ page, context }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const bar = page.getByRole("banner");
  const tabs = page.getByRole("navigation", { name: "App" });

  // in a browser tab: the website
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  await expect(page.locator("[data-get-app]")).toBeVisible();
  await expect(tabs).toBeHidden();
  // the website is for looking around: it has no way in, and what is for acting says it is in the app
  await expect(bar.getByRole("link", { name: "Sign in" })).toBeHidden();
  await expect(bar.getByRole("link", { name: "Notifications" })).toHaveCount(0);
  await page.goto("/signin");
  await expect(page.getByRole("heading", { level: 1, name: "Signing in is in the app" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Continue with Apple" })).toBeHidden();
  await page.goto("/new");
  await expect(page.locator("[data-in-the-app]")).toBeVisible();
  await expect(page.getByLabel("What happened?")).toBeHidden();
  await page.goto("/feedback");
  await expect(page.getByRole("heading", { level: 1, name: "This is in the Prosophic app" })).toBeVisible();
  await page.locator("[data-in-the-app]").getByRole("link", { name: "Get the app" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Get the Prosophic app" })).toBeVisible();

  // the same page, as the installed app
  await openedAsTheApp(context);
  await page.goto("/");
  await expect(page.locator("[data-get-app]")).toBeHidden();   // (the app does not lead to itself)
  // opened for the first time on this device, it is on Home: nothing to go through (its opening, the logo and the
  // name for a moment, goes by itself: the test after this one)
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(tabs).toBeVisible();
  await expect(tabs).toBeVisible();
  // (pictures alone, each with its name for a screen reader: the owner, 22 October 2026)
  await expect(tabs.getByRole("link")).toHaveCount(5);
  for (const name of ["Home", "Discover", "Report something", "Inbox", "You"]) await expect(tabs.getByRole("link", { name, exact: true }), name).toBeVisible();
  await expect(tabs.getByRole("link").first()).toHaveText("");
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await expect(page.getByRole("contentinfo")).toBeHidden();
  await expect(page.locator("#app-bar-title")).toHaveText("");   // Home: the logo alone
  await page.screenshot({ path: testInfo.outputPath("app-home.png") });

  // the app is for phones: on a wide screen it is the same app, tabs along the bottom still
  await page.setViewportSize({ width: 1280, height: 800 });
  const where = (await tabs.boundingBox())!;
  expect(where.y + where.height).toBeGreaterThan(790);
  expect(where.y).toBeGreaterThan(700);
  await page.setViewportSize({ width: 390, height: 800 });

  // the camera, for someone not signed in too: recording asks them to sign in first
  await page.goto("/capture");
  await expect(page.getByRole("link", { name: "Sign in to record" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in to record" })).toHaveAttribute("href", "/signin?callbackUrl=%2Fcapture");
  await page.goto("/");

  // a tab: a main screen, so the logo stays and there is no back arrow
  await tabs.getByRole("link", { name: "Discover" }).click();
  await expect(page).toHaveURL(/\/discover$/);
  await expect(tabs.getByRole("link", { name: "Discover" })).toHaveAttribute("aria-current", "page");
  await expect(bar.getByRole("link", { name: "Prosophic, home" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Go back" })).toBeHidden();

  // "You", at the lower right: what the website keeps in its footer and its account menu
  await tabs.getByRole("link", { name: "You" }).click();
  await expect(page.getByText("You are not signed in")).toBeVisible();
  for (const name of ["How it works", "Rules", "Public record", "Terms of Service", "Privacy Policy", "Cookie Policy"]) {
    await expect(page.getByRole("main").getByRole("link", { name })).toBeVisible();
  }
  await page.screenshot({ path: testInfo.outputPath("app-you.png"), fullPage: true });

  // not a main screen: a back arrow where the logo was, and it goes back to where the person was
  await page.getByRole("main").getByRole("link", { name: "Rules" }).click();
  await expect(bar.getByRole("link", { name: "Prosophic, home" })).toBeHidden();
  await bar.getByRole("button", { name: "Go back" }).click();
  await expect(page).toHaveURL(/\/you$/);

  expect(errors).toEqual([]);
});

test("opened as the app, it shows its logo and the name drawn out of it, then the app, once until it is closed; the website never does", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const fetched: string[] = [];
  page.on("response", (response) => {
    if (/\/wordmark-(mark|name)\.png\?v=/.test(response.url())) fetched.push(`${response.status()} ${new URL(response.url()).pathname} ${response.headers()["cache-control"]}`);
  });
  const opening = page.locator(".app-opening");

  // in a browser tab: never, and its pictures are not even fetched
  await page.goto("/discover");
  await expect(page.locator("html")).not.toHaveAttribute("data-opening");
  await expect(opening).toBeHidden();
  // (at the foot of the website, the name)
  await expect(page.getByRole("contentinfo").getByRole("img", { name: "Prosophic" })).toBeVisible();

  // opened as the app: the logo and the name, over everything, from the moment the page is drawn...
  await openedAsTheApp(context, { justOpened: true });
  await page.goto("/discover", { waitUntil: "commit" });
  await expect(page.locator("html")).toHaveAttribute("data-opening", "1");
  await expect(opening).toBeVisible();
  // ...in its two parts, from the address with their version, which a browser may keep for good
  await expect.poll(() => fetched.length).toBe(2);
  expect(fetched.sort()).toEqual(["200 /wordmark-mark.png public, max-age=31536000, immutable", "200 /wordmark-name.png public, max-age=31536000, immutable"]);
  // ...then it goes by itself, and the app is there to use
  await expect(opening).toBeHidden({ timeout: 6_000 });
  const tabs = page.getByRole("navigation", { name: "App" });
  await tabs.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL(/\/(inbox|signin)/);

  // a page loaded afresh before the app is closed: straight on
  await page.goto("/discover");
  await expect(page.locator("html")).toHaveAttribute("data-app", "1");
  await expect(page.locator("html")).not.toHaveAttribute("data-opening");
  await expect(opening).toBeHidden();
  expect(errors).toEqual([]);
});

});

test("signed in, the Inbox holds messages and notifications, and You (at the lower right) is where signing out is", async ({ page }, testInfo) => {
  const { username } = await signInAsNewPerson(page, "appuser");
  await page.goto("/");
  const bar = page.getByRole("banner");
  const tabs = page.getByRole("navigation", { name: "App" });

  // the bar at the top has the logo alone: messages and notifications are in the Inbox, search at its top right
  for (const name of ["Notifications", "Messages", "Search", "You"]) await expect(bar.getByRole("link", { name, exact: true }), name).toHaveCount(0);
  await expect(bar.getByLabel("Your account")).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("app-home-signed-in.png") });
  await tabs.getByRole("link", { name: "Inbox" }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Notifications" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Search" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "New group chat" })).toBeVisible();

  // the camera icon opens the camera, which fills the screen; closing it goes back
  await tabs.getByRole("link", { name: "Report something" }).click();
  await expect(page).toHaveURL(/\/capture$/);
  await expect(page.getByRole("button", { name: "Take a picture, or hold to record" })).toBeVisible();
  await page.getByRole("link", { name: "Close the camera" }).click();
  await expect(page).toHaveURL(/\/inbox$/);

  await tabs.getByRole("link", { name: "You", exact: true }).click();
  await expect(page.getByRole("main").getByText(`@${username}`).first()).toBeVisible();
  // (messages, notifications and search are in the Inbox: You does not list them again)
  for (const name of ["Messages", "Notifications", "Search"]) await expect(page.getByRole("main").getByRole("link", { name, exact: true }), name).toHaveCount(0);

  // Settings is one tap from You
  await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.locator("#app-bar-title")).toHaveText("Settings");
  await page.getByRole("heading", { name: "Account", exact: true }).click();
  await expect(page.getByRole("main").getByText("Signed in as")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("app-settings.png"), fullPage: true });
  await bar.getByRole("button", { name: "Go back" }).click();
  await expect(page.getByRole("main").getByText("You", { exact: true })).toHaveCount(1);   // back on You (its own heading)
  await expect(page.locator("#app-bar-title")).toHaveText("You");
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(bar.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("what is posted in the app is on the website: they are the same site, with the same posts and files", async ({ page, browser }) => {
  test.setTimeout(300_000);   // (signing in, setting up, an upload, publishing, and a second browser: long on a small machine)
  // in the installed app, someone publishes a report with a photo
  await signInAsNewPerson(page, "appposter");
  await page.goto("/");
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Report something" }).click();
  await page.getByRole("link", { name: "Write a report" }).click();
  await page.getByLabel("Headline").fill("Bus shelter down on Mill Street");
  await page.getByLabel("What happened?").fill("The bus shelter on Mill Street was knocked over last night.");
  await page.getByLabel(/Where\?/).fill("Mill Street");
  const photo = await sharp({ create: { width: 120, height: 80, channels: 3, background: "#3a6a9a" } }).png().toBuffer();
  await page.locator('input[type="file"]').setInputFiles({ name: "shelter.png", mimeType: "image/png", buffer: photo });
  await page.getByRole("button", { name: "Upload without blurring" }).click();
  await expect(page.getByText("shelter.png")).toBeVisible();
  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bus shelter down on Mill Street" })).toBeVisible();
  const post = new URL(page.url()).pathname;

  // someone else, in an ordinary browser on the website, not signed in: the same report, and its photo
  const elsewhere = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 1280, height: 800 } });
  const visitor = await elsewhere.newPage();
  await visitor.goto("/");
  await expect(visitor.getByRole("navigation", { name: "Main" })).toBeVisible();          // the website, not the app
  await expect(visitor.getByRole("navigation", { name: "App" })).toBeHidden();
  await visitor.getByRole("link", { name: "Bus shelter down on Mill Street" }).first().click();
  await expect(visitor).toHaveURL(new RegExp(`${post}$`));
  await expect(visitor.getByRole("heading", { level: 1, name: "Bus shelter down on Mill Street" })).toBeVisible();
  // ...to read, not to act on: the website shows no Like, no Reply, no way to report it
  await expect(visitor.getByRole("button", { name: /^Like/ })).toBeHidden();
  await expect(visitor.getByRole("link", { name: "Reply" })).toBeHidden();
  await expect(visitor.getByText("Report this post")).toBeHidden();
  const picture = visitor.locator('main img:not([src^="/logo"])');
  await expect(picture).toHaveCount(1);
  expect((await visitor.request.get(new URL((await picture.getAttribute("src"))!, visitor.url()).href)).status()).toBe(200);
  // And where it happened, on the website's Discover page, which is a map of the news. A place is on the map once its
  // name has been looked up, which the site does by itself a few seconds after the place's first report. The test
  // says what that lookup found, so that it does not depend on it: first nothing (and that it has been asked, so
  // that it is not asked again), then a position.
  await visitor.route("**/map/tiles/**", (route) => route.abort());   // (no test asks OpenStreetMap for its pictures)
  // (the test server's own database: scripts/e2e-server.mjs)
  const database = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await database.connect();
  const bubble = visitor.getByRole("button", { name: /Bus shelter down on Mill Street/ });
  // with no position, the place is named along the top of the page, and its news can be opened from there
  await expect(async () => {
    // (again if the site's own lookup answered in between)
    await database.query(`UPDATE "Location" SET latitude = NULL, longitude = NULL, "geocodedAt" = $1 WHERE name = 'Mill Street'`, [new Date()]);
    await visitor.goto("/discover");
    await expect(visitor.getByText("Not on the map yet:")).toBeVisible({ timeout: 15_000 });
    await expect(visitor.getByRole("link", { name: "Mill Street" })).toBeVisible({ timeout: 5_000 });
    await expect(bubble).toHaveCount(0);
  }).toPass({ timeout: 120_000 });
  // with a position, its news is a bubble on the map
  const placed = await database.query(`UPDATE "Location" SET latitude = 44.95, longitude = -93.09 WHERE name = 'Mill Street'`);
  await database.end();
  expect(placed.rowCount).toBe(1);
  // (the page itself notes when the credit in the map's corner opens and when it folds: see below)
  await visitor.addInitScript(() => {
    const seen = { opened: 0, folded: 0 };
    (window as unknown as { creditSeen: typeof seen }).creditSeen = seen;
    new MutationObserver(() => {
      const box = document.querySelector<HTMLElement>(".map-credit");
      if (!box) return;
      if (box.dataset.open === "true" && !seen.opened) seen.opened = performance.now();
      if (box.dataset.open === "false" && seen.opened && !seen.folded) seen.folded = performance.now();
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-open"] });
  });
  await visitor.reload();
  await expect(bubble).toBeVisible();
  // The map's corner says whose data it is drawn from, with their licence: the condition on which OpenStreetMap's
  // data may be used. It is there as the map opens, with nothing pressed, for at least the five seconds their rules
  // ask; only then does it fold by itself, and the "i" beside it brings it back.
  const credit = visitor.locator(".map-credit");
  const creditSeen = () => visitor.evaluate(() => (window as unknown as { creditSeen: { opened: number; folded: number } }).creditSeen);
  await expect.poll(async () => (await creditSeen()).folded, { timeout: 60_000 }).toBeGreaterThan(0);
  const { opened, folded } = await creditSeen();
  expect(folded - opened).toBeGreaterThanOrEqual(5000);
  await expect(credit.getByRole("link", { name: "OpenStreetMap" })).toBeHidden();
  await credit.getByRole("button", { name: "Whose map data this is" }).click();
  await expect(credit).toHaveText(/© OpenStreetMap contributors/);
  await expect(credit.getByRole("link", { name: "OpenStreetMap" })).toBeVisible();
  await expect(credit.getByRole("link", { name: "OpenStreetMap" })).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
  await expect(bubble.locator("img")).toHaveJSProperty("complete", true);   // (the small picture of its photo)
  await expect(visitor.getByText("Not on the map yet:")).toBeHidden();
  // touching the bubble shows the news from there: the place, the report and its photo (and, the map being used,
  // the credit folds again)
  await bubble.click();
  await expect(credit.getByRole("link", { name: "OpenStreetMap" })).toBeHidden();
  const here = visitor.getByRole("region", { name: "News here" });
  await expect(here.getByRole("heading", { level: 2 }).getByRole("link", { name: "Mill Street" })).toBeVisible();
  await expect(here.getByRole("link", { name: "Bus shelter down on Mill Street" })).toBeVisible();
  await expect(here.locator("img")).toHaveCount(1);
  // the slider is how far the map reaches: taken further out, the bubble is still there
  const reach = visitor.locator("output");
  const before = (await reach.textContent())!;
  await visitor.getByRole("slider", { name: "Radius" }).fill("85");
  await expect(reach).not.toHaveText(before);
  await expect(bubble).toBeVisible();
  await visitor.keyboard.press("Escape");
  await expect(here).toBeHidden();
  await elsewhere.close();
});
