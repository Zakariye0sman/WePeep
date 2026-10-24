// Feedback, in the app: someone not signed in and someone signed in each send some; neither can read the inbox; the
// person who runs the site (made an administrator from the server, as docs/features/moderation-and-safety.md says) reads it and deals with it.
import { spawnSync } from "node:child_process";

import { E2E_DATABASE_URL, expect, signInAsNewPerson, signOut, test } from "./helpers";

test("anyone can send feedback, and only the person who runs the site reads it", async ({ page }) => {
  // someone who has not signed in, from the app's "You" screen
  await page.goto("/you");
  await page.getByRole("main").getByRole("link", { name: "Give feedback" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Feedback" })).toBeVisible();
  await page.getByRole("button", { name: "Send feedback" }).click();   // nothing written: the browser asks for it
  await expect(page.getByRole("main").getByRole("status")).toHaveCount(0);   // (the page's own: the app's place for brief notices is always there, empty)
  await page.getByLabel("An idea").check();
  await page.getByLabel("Your feedback").fill("Let me sort the headlines by time.");
  await page.getByLabel("Your email (optional)").fill("visitor@example.test");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.getByText("Thank you. Your feedback has been sent, and a person will read it.")).toBeVisible();
  await expect(page.getByLabel("Your feedback")).toHaveValue("");   // (the form is cleared: it is not sent twice by mistake)

  // someone signed in, the same way: no address is asked for
  const { email, username } = await signInAsNewPerson(page, "critic");
  await page.goto("/you");
  await page.getByRole("main").getByRole("link", { name: "Give feedback" }).click();
  await expect(page.getByText(`Sent as @${username}`)).toBeVisible();
  await expect(page.getByLabel("Your email (optional)")).toHaveCount(0);
  await page.getByLabel("Your feedback").fill("The map stays grey on my phone.");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.getByText("Thank you. Your feedback has been sent")).toBeVisible();

  // they cannot read what people sent: to them the inbox does not exist
  await page.goto("/feedback/inbox");
  await expect(page.getByRole("heading", { name: "Feedback inbox" })).toHaveCount(0);
  await expect(page.getByText("Let me sort the headlines by time.")).toHaveCount(0);

  // the person who runs the site makes their account an administrator, from the server
  const made = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", ["tsx", "scripts/set-role.ts", email, "ADMIN"], {
    env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
    shell: process.platform === "win32",
    encoding: "utf8",
  });
  expect(made.stdout).toContain(`@${username} was USER and is now ADMIN`);

  await page.goto("/feedback/inbox");
  await expect(page.getByRole("heading", { level: 1, name: "Feedback inbox" })).toBeVisible();
  const items = page.locator('[data-feedback="NEW"]');
  await expect(items).toHaveCount(2);
  const fromVisitor = items.filter({ hasText: "Let me sort the headlines by time." });
  await expect(fromVisitor).toContainText("An idea");
  await expect(fromVisitor).toContainText("a visitor, who can be answered at visitor@example.test");
  await expect(fromVisitor).toContainText("in the app, coming from /you");
  const fromCritic = items.filter({ hasText: "The map stays grey on my phone." });
  await expect(fromCritic).toContainText("Something is not working");
  await expect(fromCritic.getByRole("link", { name: `@${username}` })).toBeVisible();

  // dealt with: it leaves the new ones, and is found among those dealt with
  await fromCritic.getByRole("button", { name: "Mark as dealt with" }).click();
  await expect(items).toHaveCount(1);
  await page.getByRole("link", { name: "Dealt with" }).click();
  await expect(page.locator('[data-feedback="DONE"]')).toContainText("The map stays grey on my phone.");
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Nothing has been marked as dealt with.")).toBeVisible();

  // signed out again, the inbox asks for a sign-in and shows nothing
  await signOut(page);
  await page.goto("/feedback/inbox");
  await expect(page.getByText("Let me sort the headlines by time.")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Feedback inbox" })).toHaveCount(0);
});
