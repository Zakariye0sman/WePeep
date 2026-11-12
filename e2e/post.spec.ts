import type { Page } from "@playwright/test";

import { expect, signInAsNewPerson, signOut, test } from "./helpers";

const CLAIM = "The Quarry Lane footbridge was closed on Monday.";
const badge = (page: Page) => page.locator("a.claim .badge").first();

/** Opens one of the "add evidence" forms under the first claim and attaches a link. */
async function attach(page: Page, which: "for" | "against", url: string, note?: string) {
  const summary = which === "for" ? "Add evidence for this claim" : "Add evidence against it";
  const form = page.locator("details").filter({ has: page.getByText(summary, { exact: true }) }).first();
  // (the form stays open after a first attachment: a second tap on its heading would fold it away)
  if (!(await form.evaluate((element) => (element as HTMLDetailsElement).open))) await form.getByText(summary, { exact: true }).click();
  await form.getByLabel("Link").fill(url);
  if (note) await form.getByLabel(/What does it show/).fill(note);
  await form.getByRole("button", { name: which === "for" ? "Attach evidence" : "Attach counter-evidence" }).click();
  await expect(form.getByRole("status")).toContainText("Attached");
}

test("a claim's badge follows its evidence: unsupported, supported, corroborated, disputed", async ({ page }) => {
  await signInAsNewPerson(page, "reporter");

  // write a report, mark one sentence as a claim, publish it with no evidence
  // (the app's camera icon opens the camera; a written report is one tap from there)
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Report something" }).click();
  await page.getByRole("link", { name: "Write a report" }).click();
  await page.getByLabel("Headline").fill("Footbridge closed");
  await page.getByLabel("What happened?").fill(`${CLAIM} I think it should have been fixed years ago.`);
  await page.getByLabel(/Where\?/).fill("Quarry Lane");
  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByRole("button", { name: /footbridge was closed on Monday/ }).click();
  await expect(page.getByText("1 claim marked.")).toBeVisible();
  await page.getByRole("button", { name: "Publish", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Footbridge closed" })).toBeVisible();
  const post = new URL(page.url()).pathname;
  await expect(page.locator("a.claim")).toHaveCount(1);   // the opinion was not marked, so it carries no badge
  await expect(badge(page)).toHaveText("Unsupported");

  // one source: supported
  await attach(page, "for", "https://quarry-gazette.example/footbridge");
  await expect(page.getByRole("heading", { name: "Evidence for (1)" })).toBeVisible();
  await expect(badge(page)).toHaveText("Supported");

  // a second link to the same site adds nothing
  await attach(page, "for", "https://quarry-gazette.example/footbridge-follow-up");
  await expect(page.getByRole("heading", { name: "Evidence for (2)" })).toBeVisible();
  await expect(badge(page)).toHaveText("Supported");

  // someone else adds an independent source: corroborated
  await signOut(page);
  await signInAsNewPerson(page, "neighbour");
  await page.goto(post);
  await attach(page, "for", "https://parish-council.example/notices/12");
  await expect(page.getByRole("heading", { name: "Evidence for (3)" })).toBeVisible();
  await expect(badge(page)).toHaveText("Corroborated");
  await expect(page.getByText("2 independent sources support this claim.")).toBeVisible();

  // ...and it is on its place's page, which ranks by evidence as well as time (Home's "Most corroborated" is gone: Home
  // is Following and Breaking, and Breaking leaves out an account less than a day old)
  await page.getByRole("link", { name: "Quarry Lane", exact: true }).first().click();
  await expect(page).toHaveURL(/\/discover\/[^/?#]+$/);
  await expect(page.getByRole("link", { name: "Footbridge closed", exact: true })).toBeVisible();

  // a third person challenges that one claim, with counter-evidence: disputed
  await signOut(page);
  await signInAsNewPerson(page, "sceptic");
  await page.goto(post);
  await page.getByRole("link", { name: "Challenge this claim" }).first().click();
  await expect(page.getByRole("heading", { name: "Challenge a claim" })).toBeVisible();
  await page.getByLabel("Your reply").fill("People were crossing it on Monday evening.");
  await page.getByLabel(/why does that contradict the claim/).fill("The photo report shows people on the footbridge on Monday evening.");
  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByLabel("Link").fill("https://valley-observer.example/monday-evening");
  await page.getByRole("button", { name: "Publish reply" }).click();

  await expect(page).toHaveURL(new RegExp(`${post}#post-`));
  await expect(badge(page)).toHaveText("Disputed");
  await expect(page.getByText(/Challenges the claim/)).toBeVisible();
});

test("the pages that explain the site say what the code does", async ({ page }) => {
  await page.goto("/help");
  await expect(page.getByRole("heading", { name: /Reach is earned by evidence/ })).toBeVisible();
  await expect(page.getByText("Likes, replies, reposts, shares and views do not move a post.")).toBeVisible();
  await expect(page.locator("#rules ol > li")).toHaveCount(4);
  await page.goto("/new");
  await expect(page).toHaveURL(/\/signin/);   // writing needs an account; reading does not
});
