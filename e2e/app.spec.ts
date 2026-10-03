// Prosophic as an installed app, in a real browser: every page says how to install it, the service worker starts, and
// with no connection the "You're offline" page is shown instead of the browser's error.
import { expect, test } from "@playwright/test";

test("the site can be installed as an app, and says so plainly when there is no connection", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Get the app" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Get the Prosophic app" })).toBeVisible();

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
