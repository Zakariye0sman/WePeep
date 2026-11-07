import { expect, signInAsNewPerson, test } from "./helpers";

// (In these tests no newsroom is asked for anything: the feeds are off and there is no GNews key. The News page itself
// is gone since 22 October 2026: the newsrooms' stories are in Home's feed.)

test("a news story shared into the app can be reported on, and attached as evidence for a claim", async ({ page }) => {
  await signInAsNewPerson(page, "reader");
  const story = "https://newsroom.example/harbour-bridge-reopens";
  // (as another app's "Share" hands it over: the link and its headline. There is no Debate kind of post to choose.)
  await page.goto(`/new?link=${encodeURIComponent(story)}&title=${encodeURIComponent("Harbour bridge reopens after two years")}`);
  await expect(page.getByText("About the news story:")).toContainText("Harbour bridge reopens after two years");
  // (one question since 6 November 2026: footage is a report with a photo or a video and no headline; a missing person is for official accounts)
  // (under "More options" since 7 November 2026: the first screen is the words, the pictures and where)
  await page.locator("[data-more-options] > summary").click();
  await expect(page.getByRole("group", { name: "What is it?" }).getByRole("button")).toHaveText(["A report", "A local issue", "Analysis", "Opinion", "A lost pet", "A pet found"]);
  await page.getByLabel("Headline").fill("The harbour bridge is open again");
  await page.getByLabel("What happened?").fill("The harbour bridge reopened this week. It took far too long.");
  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByRole("button", { name: /harbour bridge reopened this week/ }).click();
  await page.getByRole("button", { name: "+ Attach the news story as evidence" }).click();
  await expect(page.getByLabel("Link")).toHaveValue(story);
  await page.getByRole("button", { name: "Publish", exact: true }).click();

  await expect(page).toHaveURL(/\/post\//);
  await expect(page.locator("a.claim .badge").first()).toHaveText("Supported");
  await expect(page.getByRole("heading", { name: "Links given by the author" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Harbour bridge reopens after two years" }).first()).toHaveAttribute("href", story);
});
