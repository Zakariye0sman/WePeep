// Settings, in a real browser: a profile picture, the privacy choices and what they change for other people, which
// notifications one gets, a copy of one's own data, and signing out everywhere.
import type { Page } from "@playwright/test";
import sharp from "sharp";

import { expect, signInAsNewPerson, test } from "./helpers";

/**
 * Opens a part of Settings as a person does, with a tap on its line, unless it is open already. (Not by changing only
 * what follows the "#" of the page that is open: the page is not loaded again, and the app's router does not hear of it,
 * so the part may stay shut.)
 */
async function openPart(page: Page, id: string) {
  const part = page.locator("[data-settings-part]", { has: page.locator(`#${id}`) });
  // (again if the tap went astray: the page scrolls itself to the part its address names as it starts)
  await expect(async () => {
    // (its own line: the first summary in it; some parts have smaller ones of their own inside)
    if (!(await part.evaluate((element) => (element as HTMLDetailsElement).open))) await part.locator("summary").first().click();
    await expect(part).toHaveJSProperty("open", true, { timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
}

test("a person's own picture, privacy, notifications and data, and signing out everywhere", async ({ page, browser }) => {
  test.setTimeout(420_000);
  const me = await signInAsNewPerson(page, "settler", { place: "Quarry Vale" });
  const origin = new URL(page.url()).origin;
  // someone looking at the website, not signed in
  const elsewhere = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 800 } });
  const visitor = await elsewhere.newPage();
  await visitor.goto(`/u/${me.username}`);
  await expect(visitor.getByText("Reports from")).toBeVisible();
  await expect(visitor.locator('main img[src$="/small"]')).toHaveCount(0);

  // a profile picture: uploaded like any file, then shown on the profile as the small picture the site makes of it
  await page.goto("/settings#settings-profile");
  const picture = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#9a3a6a" } }).png().toBuffer();
  await page.getByLabel("Profile picture").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByRole("button", { name: "Change picture" })).toBeVisible({ timeout: 90_000 });
  await visitor.reload();
  const shown = visitor.locator('main img[src$="/small"]');
  await expect(shown).toHaveCount(1);
  const small = await visitor.request.get(new URL((await shown.getAttribute("src"))!, origin).href);
  expect([small.status(), small.headers()["content-type"]]).toEqual([200, "image/jpeg"]);

  // privacy: the place comes off the profile, the person is no longer found by a search for people
  await visitor.goto(`/search?q=${me.username}`);
  await expect(visitor.getByRole("main").getByRole("link", { name: new RegExp(me.username) })).toHaveCount(1);
  await openPart(page, "settings-privacy");
  await page.getByLabel("Show my place on my profile").uncheck();
  await page.getByLabel("Let people find me by searching for my name").uncheck();
  await page.getByLabel("Who may reply to your posts").selectOption("FOLLOWING");
  await page.getByLabel("Show people when I have seen their message").uncheck();
  await page.getByRole("button", { name: "Save privacy" }).click();
  await expect(page.locator("[data-settings-part]", { has: page.locator("#settings-privacy") }).getByRole("status")).toHaveText("Saved.");
  await visitor.reload();
  await expect(visitor.getByRole("main").getByRole("link", { name: new RegExp(me.username) })).toHaveCount(0);
  await visitor.goto(`/u/${me.username}`);
  await expect(visitor.getByText("Reports from")).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel("Show my place on my profile")).not.toBeChecked();
  await expect(page.getByLabel("Who may reply to your posts")).toHaveValue("FOLLOWING");
  await expect(page.getByLabel("Show my activity status to the people I message")).toBeChecked();

  // notifications: a kind switched off stays off
  await openPart(page, "settings-notifications");
  await page.getByLabel("Likes on your posts").uncheck();
  await page.getByRole("button", { name: "Save notifications" }).click();
  await expect(page.locator("[data-settings-part]", { has: page.locator("#settings-notifications") }).getByRole("status")).toHaveText("Saved.");
  await page.reload();
  await expect(page.getByLabel("Likes on your posts")).not.toBeChecked();
  await expect(page.getByLabel("New followers")).toBeChecked();

  // a copy of their data: one file, theirs, and the account is told it was made
  await openPart(page, "settings-account");
  await expect(page.getByRole("link", { name: "Download your data" })).toHaveAttribute("href", "/api/account/export");
  const copy = await page.request.get("/api/account/export");
  expect(copy.status()).toBe(200);
  expect(copy.headers()["content-disposition"]).toContain(`wepeop-${me.username}-`);
  const data = (await copy.json()) as { account: { username: string; email: string; place: string | null }; choices: { notificationsSwitchedOff: string[]; foundBySearch: boolean; whoMayReplyToYourPosts: string } };
  expect(data.account).toMatchObject({ username: me.username, email: me.email, place: "Quarry Vale" });
  expect(data.choices).toMatchObject({ notificationsSwitchedOff: ["LIKE"], foundBySearch: false, whoMayReplyToYourPosts: "FOLLOWING" });
  expect((await visitor.request.get("/api/account/export")).status()).toBe(401);   // (nobody else's to ask for)
  await page.goto("/notifications");
  await expect(page.getByRole("main")).toContainText("A copy of your data was downloaded");

  // signing out everywhere ends this session too
  await page.goto("/settings#settings-safety");
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page).toHaveURL(/\/signin\?everywhere=1/);
  await expect(page.getByText("You are signed out on every device.")).toBeVisible();
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/signin/);
  await elsewhere.close();
});
