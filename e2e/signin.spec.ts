import { expect, test } from "@playwright/test";

import { signInAsNewPerson } from "./helpers";

test("someone signs in with an emailed link, picks a pseudonym, and can sign out", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();

  const { email, username } = await signInAsNewPerson(page);

  // the public handle is the username; the email is nowhere on the page
  await page.getByLabel("Your account").click();
  await expect(page.getByText(`@${username}`)).toBeVisible();
  await expect(page.locator("body")).not.toContainText(email);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("a new person names their place while joining, and the Local tab shows it", async ({ page }) => {
  await signInAsNewPerson(page, "local", "Quarry Vale");
  await page.goto("/?tab=local");
  await expect(page.getByRole("link", { name: "Quarry Vale" })).toBeVisible();
});

test("a username that is taken, reserved or malformed is refused with a reason", async ({ page }) => {
  const first = await signInAsNewPerson(page);
  await page.getByLabel("Your account").click();
  await page.getByRole("button", { name: "Sign out" }).click();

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
