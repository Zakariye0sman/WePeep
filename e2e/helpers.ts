import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

import { OPENING_KEY } from "../src/lib/site/app";

/** The test server's own database (scripts/e2e-server.mjs), for a test that changes something behind the site's back. */
export const E2E_DATABASE_URL = `postgresql://postgres:e2e@127.0.0.1:${process.env.E2E_DATABASE_PORT ?? 55440}/prosophic_e2e`;

/**
 * From here on, pages in this browser are told they were opened from a phone's home screen. That is how an iPhone
 * says it; the page answers to it exactly as it answers to an installed window elsewhere (lib/site/app.ts: APP_BOOT), which
 * a test browser cannot be put into. As if the app had been opened already in this visit, so that its opening (the
 * logo and the name over the screen for a moment, components/shell/app-opening.tsx) is not in front of every test;
 * `justOpened` for a test of the opening itself.
 */
export const openedAsTheApp = (context: BrowserContext, { justOpened = false } = {}) =>
  context.addInitScript(
    ({ justOpened, key }) => {
      Object.defineProperty(Navigator.prototype, "standalone", { get: () => true, configurable: true });
      if (!justOpened) {
        try {
          sessionStorage.setItem(key, "1");
        } catch {
          // (a page with nowhere to keep it shows no opening anyway)
        }
      }
    },
    { justOpened, key: OPENING_KEY },
  );

/**
 * The tests run as the installed app unless one says otherwise: signing in and everything a person does is in the
 * app, and the website is for looking around. A test of the website itself asks for it: `test.use({ asApp: false })`.
 */
export const test = base.extend<{ asApp: boolean }>({
  asApp: [true, { option: true }],
  context: async ({ context, asApp }, run) => {
    if (asApp) await openedAsTheApp(context);
    // (each test as a connection of its own, as Cloudflare would say it: every test reaches the server from this
    // machine, and the whole suite signs up far more people than one connection may in an hour,
    // lib/moderation/limits.ts signInFrom. Tests of the limit itself set their own.)
    await context.setExtraHTTPHeaders({ "cf-connecting-ip": `198.51.100.${Math.floor(Math.random() * 250) + 1}-${Date.now().toString(36)}` });
    await run(context);
  },
});
export { expect };

/** What the app shows someone who is signed in: their "You" tab, at the lower right (their picture). */
export const signedIn = (page: Page) => page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "You", exact: true });

/** Signs out, from the "You" screen, where the app keeps it. */
export async function signOut(page: Page) {
  await page.goto("/you");
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
}

let counter = 0;

/**
 * Signs in a brand-new person by emailed link (shown on the page in development) and gives them a username. Then the
 * rest of setting up: with `place`, they name their place first; with `setUp`, the test goes through the steps itself
 * (this returns at step 2, their place); otherwise they skip the rest.
 */
export async function signInAsNewPerson(page: Page, prefix = "reporter", options: { place?: string; setUp?: boolean; born?: number } = {}): Promise<{ email: string; username: string }> {
  counter += 1;
  const tag = `${Date.now().toString(36)}${counter}`;
  const email = `${prefix}-${tag}@example.test`;
  const username = `${prefix}_${tag}`.slice(0, 30);
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await page.locator("#dev-signin-link").click();
  await expect(page.getByRole("heading", { name: "Choose a username" })).toBeVisible();
  await page.getByRole("textbox", { name: "Username" }).fill(username);
  await page.getByLabel("Month").selectOption("6");
  await page.getByLabel("Year").fill(String(options.born ?? 1990));
  // (the screen slides in as it opens, and a tick made while it moves can be lost: tick until it holds)
  await expect(async () => {
    const agree = page.getByRole("checkbox", { name: /I agree to the Terms of Service/ });
    await agree.check();
    await expect(agree).toBeChecked({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  if (options.born) return { email, username };   // (a teen, or someone too young: what comes next is what the test is for)
  await expect(page.getByRole("heading", { name: "Where are you?" })).toBeVisible();
  if (options.setUp) return { email, username };
  if (options.place) {
    await page.getByRole("combobox", { name: "Your place (optional)" }).fill(options.place);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "What do you want to watch?" })).toBeVisible();
  }
  await page.getByRole("button", { name: "Skip the rest of setup" }).click();
  await expect(signedIn(page)).toBeVisible();
  return { email, username };
}
