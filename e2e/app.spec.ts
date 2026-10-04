// Prosophic as an installed app, in a real browser: every page says how to install it, the service worker starts, and
// with no connection the "You're offline" page is shown instead of the browser's error. Opened as the installed app
// it looks like an app (tabs, a top bar with the screen's name and a back arrow, a "You" screen), and in a browser tab
// like the website it is.
import { expect, test, type BrowserContext } from "@playwright/test";

import { signInAsNewPerson } from "./helpers";

/**
 * From here on, pages in this browser are told they were opened from a phone's home screen. That is how an iPhone
 * says it; the page answers to it exactly as it answers to an installed window elsewhere (lib/app.ts: APP_BOOT), which
 * a test browser cannot be put into. `firstTime`: nothing says the introduction has been seen, so it is shown.
 */
const openedAsTheApp = (context: BrowserContext, { firstTime = false } = {}) =>
  context.addInitScript((seen) => {
    Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });
    if (seen) localStorage.setItem("prosophic.intro", "seen");
  }, !firstTime);

test("the site can be installed as an app, and says so plainly when there is no connection", async ({ page, context }) => {
  await page.goto("/");
  // the website leads to the app: a line across the top says so, and it can be put away for good on a device
  const lead = page.getByRole("complementary", { name: "Get the app" });
  await expect(lead).toContainText("Prosophic is made for your phone.");
  await lead.getByRole("button", { name: "Not now" }).click();
  await expect(lead).toBeHidden();
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(lead).toBeHidden();
  await page.evaluate(() => localStorage.removeItem("prosophic.app-banner"));
  await page.reload();
  await lead.getByRole("link", { name: "Get the app" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Get the Prosophic app" })).toBeVisible();
  await expect(lead).toHaveCount(0);   // (not on the page it leads to)

  // ...and so does the foot of every page
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Get the app" }).click();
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
  await page.goto("/news").catch(() => undefined);
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();

  // ...and comes back: the page asked for loads by itself (the offline page asks the site every few seconds)
  await context.setOffline(false);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/news");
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
  await expect(page.getByRole("dialog", { name: "Welcome to Prosophic" })).toBeHidden();   // the app's introduction is the app's

  // the same page, as the installed app
  await openedAsTheApp(context);
  await page.goto("/");
  await expect(page.locator("[data-get-app]")).toBeHidden();   // (the app does not lead to itself)
  await expect(tabs).toBeVisible();
  await expect(tabs.getByRole("link")).toHaveText(["Home", "News", "Report", "Debate", "Local"]);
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

  // a tab: a main screen, so the logo stays and there is no back arrow
  await tabs.getByRole("link", { name: "News" }).click();
  await expect(page).toHaveURL(/\/news$/);
  await expect(tabs.getByRole("link", { name: "News" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#app-bar-title")).toHaveText("News");
  await expect(bar.getByRole("link", { name: "Prosophic, home" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Go back" })).toBeHidden();

  // "You": what the website keeps in its footer and its account menu
  await bar.getByRole("link", { name: "More" }).click();
  await expect(page.getByText("You are not signed in")).toBeVisible();
  for (const name of ["How it works", "Rules", "Public record", "Terms of Service", "Privacy Policy", "Cookie Policy"]) {
    await expect(page.getByRole("main").getByRole("link", { name })).toBeVisible();
  }
  await page.screenshot({ path: testInfo.outputPath("app-you.png"), fullPage: true });

  // not a main screen: a back arrow where the logo was, and it goes back to where the person was
  await expect(bar.getByRole("link", { name: "Prosophic, home" })).toBeHidden();
  await bar.getByRole("button", { name: "Go back" }).click();
  await expect(page).toHaveURL(/\/news$/);

  expect(errors).toEqual([]);
});

test("signed in, the app's top bar leads to messages, notifications and You, where signing out is", async ({ page, context }, testInfo) => {
  const { username } = await signInAsNewPerson(page, "appuser");
  await openedAsTheApp(context);
  await page.goto("/");
  const bar = page.getByRole("banner");

  await expect(bar.getByRole("link", { name: "Notifications" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Messages" })).toBeVisible();
  // the website's drop-down menu and its Report button are put away: "You" and the round tab do that here
  await expect(bar.getByLabel("Your account")).toBeHidden();
  await expect(bar.getByRole("link", { name: "Report" })).toBeHidden();
  await page.screenshot({ path: testInfo.outputPath("app-home-signed-in.png") });

  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Report" }).click();
  await expect(page).toHaveURL(/\/new/);
  await expect(page.locator("#app-bar-title")).toHaveText("New post");

  await bar.getByRole("link", { name: "You", exact: true }).click();
  await expect(page.getByRole("main").getByText(`@${username}`).first()).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Messages" })).toBeVisible();

  // Settings is one tap from You
  await page.getByRole("main").getByRole("link", { name: "Settings" }).click();
  await expect(page.locator("#app-bar-title")).toHaveText("Settings");
  await expect(page.getByRole("main").getByText("Signed in as")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("app-settings.png"), fullPage: true });
  await bar.getByRole("button", { name: "Go back" }).click();
  await expect(page.getByRole("main").getByText("You", { exact: true })).toHaveCount(1);   // back on You (its own heading)
  await expect(page.locator("#app-bar-title")).toHaveText("You");
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(bar.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("the first time the installed app is opened it introduces itself, with movement, and not again", async ({ page, context }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await openedAsTheApp(context, { firstTime: true });
  await page.goto("/");

  const intro = page.getByRole("dialog", { name: "Welcome to Prosophic" });
  const screen = (title: string) => intro.getByRole("heading", { name: title });
  await expect(screen("Welcome to Prosophic")).toBeVisible();
  // the logo comes up like a shoot (the movement is switched off only for a device that asks for less of it)
  expect(await intro.locator("img").first().evaluate((picture) => getComputedStyle(picture).animationName)).toBe("intro-sprout");
  await page.waitForTimeout(1400);
  await page.screenshot({ path: testInfo.outputPath("intro-1-welcome.png") });

  await intro.getByRole("button", { name: "Next" }).click();
  await expect(screen("Report what happens where you live")).toBeVisible();
  await page.waitForTimeout(1100);
  await page.screenshot({ path: testInfo.outputPath("intro-2-report.png") });

  await intro.getByRole("button", { name: "Next" }).click();
  await expect(screen("Every claim shows its evidence")).toBeVisible();
  await expect(intro.getByText("Corroborated", { exact: true })).toBeVisible();   // the site's own badges, arriving one by one
  await page.waitForTimeout(2000);
  await page.screenshot({ path: testInfo.outputPath("intro-3-claims.png") });

  // by the keyboard, back again, and straight to a screen by its dot
  await page.keyboard.press("ArrowRight");
  await expect(screen("Reach is earned by evidence")).toBeVisible();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: testInfo.outputPath("intro-4-ranking.png") });
  await intro.getByRole("button", { name: "Back" }).click();
  await expect(screen("Every claim shows its evidence")).toBeVisible();
  await intro.getByRole("button", { name: "Go to screen 5" }).click();
  await expect(screen("You're ready")).toBeVisible();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: testInfo.outputPath("intro-5-ready.png") });

  // done: the app is under it, and it is remembered
  await intro.getByRole("button", { name: "Look around first" }).click();
  await expect(intro).toBeHidden();
  await expect(page.getByRole("navigation", { name: "App" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("prosophic.intro"))).toBe("seen");
  await page.reload();
  await expect(page.getByRole("navigation", { name: "App" })).toBeVisible();
  await expect(intro).toBeHidden();

  // ...and can be seen again from the You screen
  await page.goto("/you");
  await page.getByRole("button", { name: "See the introduction again" }).click();
  await expect(screen("Welcome to Prosophic")).toBeVisible();
  await intro.getByRole("button", { name: "Skip" }).click();
  await expect(intro).toBeHidden();

  expect(errors).toEqual([]);
});
