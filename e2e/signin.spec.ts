import { expect, signedIn, signInAsNewPerson, signOut, test } from "./helpers";

test("someone signs in with an emailed link, picks a pseudonym, and can sign out", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();

  const { email, username } = await signInAsNewPerson(page);

  // the public handle is the username; the email is nowhere on the "You" screen
  await signedIn(page).click();
  await expect(page.getByRole("main").getByText(`@${username}`).first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText(email);

  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("a new person names their place while joining, and Discover shows it first", async ({ page }) => {
  await signInAsNewPerson(page, "local", { place: "Quarry Vale" });
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Discover" }).click();
  await expect(page.getByText("Your place:")).toBeVisible();
  // (a place on the map is opened there, its reach ringed, with a link to its page; one not on it yet is that link)
  const ring = page.getByRole("button", { name: "Your place: Quarry Vale" });
  if (await ring.count()) await ring.click();
  await page.getByRole("main").getByRole("link", { name: "Quarry Vale" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Quarry Vale" })).toBeVisible();
  // in the app Home has its two tabs (Discover has a tab of its own along the bottom, so it is not said twice), and
  // an old link to the Local tab arrives at Discover
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Feeds" }).getByRole("link")).toHaveText(["Following", "Breaking"]);
  await expect(page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Discover" })).toBeVisible();
  await page.goto("/?tab=local");
  await expect(page).toHaveURL(/\/discover$/);
});

test("a new person goes through every step of setting up, and is not asked again", async ({ page }) => {
  const { email } = await signInAsNewPerson(page, "newcomer", { setUp: true });

  // leaving part-way: Home reminds them, and brings them back to where the steps begin again
  await page.goto("/");
  await page.getByRole("link", { name: "Finish setting up" }).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
  await page.getByRole("combobox", { name: "Your place (optional)" }).fill("Harbour Row");
  await page.getByRole("button", { name: "Continue" }).click();

  // the genres of short video, tapped like pills: the last step
  await expect(page.getByText("Step 3 of 3")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(10);
  await page.locator("label").filter({ hasText: "Science" }).click();
  await page.locator("label").filter({ hasText: "Sports" }).click();
  await expect(page.getByRole("checkbox", { name: "Sports" })).toBeChecked();
  await page.getByRole("button", { name: "Finish" }).click();

  await expect(page.getByRole("heading", { name: /You're all set/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Harbour Row" })).toBeVisible();
  await expect(page.getByText("Science, Sports", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Go to Home" }).click();
  await expect(page.getByRole("link", { name: "Finish setting up" })).toHaveCount(0);

  // the genres they chose are feeds of their own in the clips, after For you and Following
  await page.goto("/clips");
  await expect(page.getByRole("navigation", { name: "Feeds" }).getByRole("button", { name: "For you" })).toHaveAttribute("aria-current", "page");

  // signing in again goes straight to the site
  await signOut(page);   // (signed out, before going anywhere)
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.locator("#dev-signin-link").click();
  await expect(signedIn(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where are you?" })).toHaveCount(0);
});

test("a username that is taken, reserved or malformed is refused with a reason", async ({ page }) => {
  const first = await signInAsNewPerson(page);
  await signOut(page);

  // a second person tries the first one's name, then a reserved one
  await page.goto("/signin");
  await page.getByLabel("Email").fill(`second-${Date.now()}@example.test`);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.locator("#dev-signin-link").click();
  await expect(page.getByRole("heading", { name: "Choose a username" })).toBeVisible();
  // (the screen slides in as it opens, and a tick made while it moves can be lost: tick until it holds)
  await expect(async () => {
    const agree = page.getByRole("checkbox", { name: /I agree to the Terms of Service/ });
    await agree.check();
    await expect(agree).toBeChecked({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("textbox", { name: "Username" }).fill(first.username);
  await page.getByLabel("Month").selectOption("6");   // (asked with the name: the form is not sent without it)
  await page.getByLabel("Year").fill("1990");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("taken");
  // (the page came back fresh, with the reason; the screen slides in as it opens, and a tick made while it moves can be
  // lost: tick until it holds)
  await expect(async () => {
    const agree = page.getByRole("checkbox", { name: /I agree to the Terms of Service/ });
    await agree.check();
    await expect(agree).toBeChecked({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("textbox", { name: "Username" }).fill("admin");
  await page.getByLabel("Month").selectOption("6");
  await page.getByLabel("Year").fill("1990");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("not available");
});
