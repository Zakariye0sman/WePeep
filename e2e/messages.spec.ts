import { expect, test, type Page } from "@playwright/test";

import { signInAsNewPerson } from "./helpers";

async function signOut(page: Page) {
  await page.goto("/");
  await page.getByLabel("Your account").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
}

/** Signs someone who already has an account back in, by a fresh emailed link. */
async function signInAgain(page: Page, email: string) {
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await page.locator("#dev-signin-link").click();
  await expect(page.getByLabel("Your account")).toBeVisible();
}

test("two people message each other privately, share a news story, and a third person cannot look in", async ({ page }) => {
  const writer = await signInAsNewPerson(page, "writer");
  await signOut(page);
  await signInAsNewPerson(page, "reader");

  // from a profile: write to that person
  await page.goto(`/u/${writer.username}`);
  await page.getByRole("link", { name: "Message", exact: true }).click();
  await expect(page.getByRole("heading", { name: "New message" })).toBeVisible();
  await page.getByLabel("Message", { exact: true }).fill("Did you see the footbridge report?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(/\/messages\/[a-z0-9]+$/);
  const conversation = new URL(page.url()).pathname;
  await expect(page.getByRole("list", { name: "Messages" })).toContainText("Did you see the footbridge report?");

  // a news story, sent to the same person (this is where the News page's "send it to someone" leads)
  const story = "https://newsroom.example/harbour-bridge-reopens";
  await page.goto(`/messages/new?to=${writer.username}&url=${encodeURIComponent(story)}&title=${encodeURIComponent("Harbour bridge reopens after two years")}&source=${encodeURIComponent("Example Newsroom")}`);
  await expect(page.getByRole("heading", { name: "Send to someone" })).toBeVisible();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(conversation);
  await expect(page.getByRole("link", { name: "Harbour bridge reopens after two years" })).toHaveAttribute("href", story);
  await signOut(page);

  // the other person is told something is waiting, reads it, and answers
  await signInAgain(page, writer.email);
  await page.getByRole("link", { name: "Messages, 2 new" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Messages" })).toBeVisible();
  await page.getByRole("link", { name: /Shared: Harbour bridge reopens/ }).click();
  await expect(page.getByRole("list", { name: "Messages" })).toContainText("Did you see the footbridge report?");
  await page.getByRole("textbox", { name: "Message" }).fill("I did. Thanks for the story.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("list", { name: "Messages" })).toContainText("I did. Thanks for the story.");
  await expect(page.getByRole("link", { name: "Messages", exact: true })).toBeVisible();   // nothing left unread

  // blocking closes the conversation, for as long as it lasts
  await page.getByRole("button", { name: "Block", exact: true }).click();
  await expect(page.getByText("You have blocked this person.")).toBeVisible();
  await page.getByRole("button", { name: "Unblock" }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toBeVisible();
  await signOut(page);

  // signed out, and as somebody else, the conversation is not there to read
  await page.goto(conversation);
  await expect(page).toHaveURL(/\/signin/);
  await signInAsNewPerson(page, "nosy");
  const response = await page.goto(conversation);
  expect(response?.status()).toBe(404);
  await page.goto("/messages");
  await expect(page.getByText("No conversations yet.")).toBeVisible();
});

test("the sign-in page has the form, a way to create an account, and the policies at the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/signin");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Prosophic" })).toBeVisible();
  // the ways in: a link by email, and Google and Apple where the site has been set up for them
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Apple" })).toBeVisible();
  await expect(page.getByRole("region", { name: "About Prosophic" }).getByText(/Reach is earned\s*by evidence\./)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);   // no bar above the form
  await expect(page.getByRole("navigation", { name: "Legal" }).getByRole("link")).toHaveText(["Terms of Service", "Privacy Policy", "Cookie Policy", "Contact"]);
  // no picture that is not a real one: with nothing posted yet, the only picture is the site's own logo
  await expect(page.locator('main img:not([src^="/logo"])')).toHaveCount(0);

  await page.getByRole("link", { name: "Create new account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Create your Prosophic account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a link to get started" })).toBeVisible();
  await page.getByRole("link", { name: "I already have an account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to Prosophic" })).toBeVisible();
});
