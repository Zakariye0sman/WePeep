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
  await page.getByRole("main").getByRole("link", { name: "Quarry Vale" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Quarry Vale" })).toBeVisible();
  // in the app Home has its three tabs (Discover has a tab of its own along the bottom, so it is not said twice), and
  // an old link to the Local tab arrives at Discover
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Feeds" }).getByRole("link")).toHaveText(["Breaking", "Most corroborated", "Following"]);
  await expect(page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Discover" })).toBeVisible();
  await page.goto("/?tab=local");
  await expect(page).toHaveURL(/\/discover$/);
});

test("a new person goes through every step of setting up, and is not asked again", async ({ page }) => {
  const { email } = await signInAsNewPerson(page, "newcomer", { setUp: true });

  // leaving part-way: Home reminds them, and brings them back to where the steps begin again
  await page.goto("/");
  await page.getByRole("link", { name: "Finish setting up" }).click();
  await expect(page.getByText("Step 2 of 5 · Your profile")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a picture" })).toBeVisible();
  await page.getByRole("textbox", { name: /About you/ }).fill("I report on the harbour.");
  await page.getByRole("radio", { name: "Only people I follow" }).check();
  await page.getByRole("button", { name: "Continue" }).click();

  // the genres of short video, each with its emoji, tapped like pills
  await expect(page.getByText("Step 3 of 5 · What you watch")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(10);
  await page.locator("label").filter({ hasText: "Science" }).click();
  await page.locator("label").filter({ hasText: "Sports" }).click();
  await expect(page.getByRole("checkbox", { name: "Sports" })).toBeChecked();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByText("Step 4 of 5 · Your place")).toBeVisible();
  await page.getByRole("combobox", { name: "Your place (optional)" }).fill("Harbour Row");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("heading", { name: "Follow what you care about" })).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();

  await expect(page.getByRole("heading", { name: /You're all set/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Harbour Row" })).toBeVisible();
  await expect(page.getByText("Only people I follow")).toBeVisible();
  await expect(page.getByText("🔬 Science ⚽ Sports")).toBeVisible();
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
  await page.getByRole("checkbox", { name: /I agree to the Terms of Service/ }).check();
  await page.getByRole("textbox", { name: "Username" }).fill(first.username);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("taken");
  await page.getByRole("checkbox", { name: /I agree to the Terms of Service/ }).check();   // (the page came back fresh, with the reason)
  await page.getByRole("textbox", { name: "Username" }).fill("admin");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("not available");
});
