import { expect, type Page } from "@playwright/test";

let counter = 0;

/**
 * Signs in a brand-new person by emailed link (shown on the page in development) and gives them a username. Then the
 * rest of setting up: with `place`, they name their place first; with `setUp`, the test goes through the steps itself
 * (this returns at step 2); otherwise they skip the rest.
 */
export async function signInAsNewPerson(page: Page, prefix = "reporter", options: { place?: string; setUp?: boolean } = {}): Promise<{ email: string; username: string }> {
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
  await page.getByRole("checkbox", { name: /I agree to the Terms of Service/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Where are you?" })).toBeVisible();
  if (options.setUp) return { email, username };
  if (options.place) {
    await page.getByRole("combobox", { name: "Your place (optional)" }).fill(options.place);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "How Prosophic works" })).toBeVisible();
  }
  await page.getByRole("button", { name: "Skip the rest of setup" }).click();
  await expect(page.getByLabel("Your account")).toBeVisible();
  return { email, username };
}
