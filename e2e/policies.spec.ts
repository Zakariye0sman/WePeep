import { expect, signedIn, signInAsNewPerson, test } from "./helpers";

test.describe("someone visiting for the first time", () => {
  // (every other test starts with the notice already read: playwright.config.ts. On the website, where a visitor arrives.)
  test.use({ storageState: { cookies: [], origins: [] }, asApp: false });

  test("is told about cookies once, with one button, and reading sets no cookie at all", async ({ page, context }) => {
    await page.goto("/");
    const notice = page.getByRole("complementary", { name: "Cookies" });
    await expect(notice).toBeVisible();
    // (with a Mapbox token, as the test run has, it goes on to say what Mapbox keeps)
    await expect(notice).toContainText("We only use the cookies needed to sign you in, and nothing is set while you just read");
    await expect(notice.getByRole("button")).toHaveText(["OK"]);   // nothing to accept or refuse: there is nothing optional
    await expect(notice.getByRole("link", { name: "Cookie Policy" })).toHaveAttribute("href", "/cookies");

    // it is still there on the next page, until it is answered
    await page.goto("/discover");
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: "OK" }).click();
    await expect(notice).toBeHidden();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Discover" })).toBeVisible();
    await expect(notice).toBeHidden();
    expect(await page.evaluate(() => window.localStorage.getItem("wepeop.cookie-notice"))).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await page.goto("/help");
    await page.goto("/signin");
    expect(await context.cookies()).toEqual([]);   // reading, and opening the sign-in page, set nothing
  });
});

test.describe("on the website", () => {
  test.use({ asApp: false });

test("the bottom of every page leads to the terms, the privacy policy and the cookie policy", async ({ page }) => {
  await page.goto("/");
  const legal = page.getByRole("navigation", { name: "Legal" });
  await expect(legal.getByRole("link")).toHaveText(["Terms of Service", "Privacy Policy", "Cookie Policy", "Contact"]);
  await expect(page.getByRole("complementary", { name: "Cookies" })).toBeHidden();

  await legal.getByRole("link", { name: "Terms of Service" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeVisible();
  await expect(page.getByText(/^Effective \d+ \w+ \d{4}$/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Viewpoints" })).toBeVisible();

  await page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: "Privacy Policy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
  await expect(page.getByText("We don't sell your data.")).toBeVisible();

  await page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: "Cookie Policy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cookie Policy" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "authjs.session-token" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "wepeop.cookie-notice" })).toBeVisible();
});
});

test("creating an account means agreeing to the terms, and an account can be deleted by its owner", async ({ page, context }) => {
  // the sign-in page says what signing in means
  await page.goto("/signin");
  await expect(page.getByText(/By signing in you agree to the/)).toBeVisible();

  // a username cannot be chosen without agreeing
  await page.getByLabel("Email").fill(`careful-${Date.now()}@example.test`);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.locator("#dev-signin-link").click();
  await expect(page.getByRole("heading", { name: "Choose a username" })).toBeVisible();
  const agree = page.getByRole("checkbox", { name: /I agree to the Terms of Service and the Privacy Policy/ });
  await expect(agree).not.toBeChecked();
  const username = `careful_${Date.now().toString(36)}`;
  await page.getByRole("textbox", { name: "Username" }).fill(username);
  await page.getByLabel("Month").selectOption("6");
  await page.getByLabel("Year").fill("1990");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose a username" })).toBeVisible();   // still here: the box is required
  await agree.check();
  await page.getByRole("button", { name: "Continue" }).click();
  // (the steps after the username can be skipped)
  await expect(page.getByRole("heading", { name: "Where are you?" })).toBeVisible();
  await page.getByRole("button", { name: "Skip the rest of setup" }).click();
  await expect(signedIn(page)).toBeVisible();
  expect((await context.cookies()).map((cookie) => cookie.name)).toContain("authjs.session-token");

  // deleting it, from Settings: the username must be typed, then the account and the sign-in are gone
  await page.goto(`/u/${username}`);
  await page.getByRole("main").getByRole("link", { name: "Edit profile" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await page.getByRole("heading", { name: "Account", exact: true }).click();
  await page.getByText("Delete your account", { exact: true }).click();
  await page.getByLabel(/Type your username/).fill("someone_else");
  await page.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Type your username exactly");
  await page.getByLabel(/Type your username/).fill(username);
  await page.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(page.getByText("Your account and what you posted have been deleted. You are signed out.")).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
  const gone = await page.goto(`/u/${username}`);
  expect(gone?.status()).toBe(404);
});

test("a signed-in person's helper account still works after the terms were added", async ({ page }) => {
  const { username } = await signInAsNewPerson(page, "agrees");
  await page.goto(`/u/${username}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(username);
});

test("Settings: a person changes their name and who may message them in one place, and it shows", async ({ page }) => {
  const { email, username } = await signInAsNewPerson(page, "settler");
  await signedIn(page).click();
  await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(email);   // their own email, shown to them and nobody else

  await page.getByRole("heading", { name: "Profile", exact: true }).click();
  await page.getByLabel("Display name (optional)").fill("Sam of Quarry Lane");
  await page.getByRole("combobox", { name: "Your place (optional)" }).fill("Quarry Lane");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

  await page.getByRole("heading", { name: "Messages", exact: true }).click();
  await page.getByRole("radio", { name: "Nobody" }).check();
  await page.locator("[data-settings-part]", { has: page.locator("#settings-messages") }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toHaveCount(2);
  await page.getByRole("heading", { name: "Blocked and muted", exact: true }).click();
  await expect(page.getByText("Nobody.", { exact: true })).toBeVisible();   // nobody blocked

  await page.goto(`/u/${username}`);
  await expect(page.getByRole("heading", { level: 1, name: "Sam of Quarry Lane" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Quarry Lane" })).toBeVisible();
  await page.goto("/settings#settings-messages");
  await expect(page.getByRole("radio", { name: "Nobody" })).toBeChecked();
});
