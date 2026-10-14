import { expect, signInAsNewPerson, test } from "./helpers";

// (In these tests no newsroom is asked for anything: the feeds are off and there is no GNews key. So the News page has
// nothing to show, and must say so rather than invent headlines.)

test("the News page has its three columns, its search and filters, and says so when there is no news", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/news");
  await expect(page.getByRole("heading", { level: 1, name: "News Articles", exact: true })).toBeVisible();
  await expect(page.getByText("Headlines side by side")).toHaveCount(0);   // (the paragraph that stood under the title is gone)
  await expect(page.getByRole("searchbox", { name: "Search the news" })).toBeVisible();
  // (the columns are named, and that is all: no count beside the name)
  await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: /^(Left|Unbiased|Right)/ })).toHaveText(["Left", "Unbiased", "Right"]);
  await expect(page.getByRole("button", { name: "Show older headlines" })).toHaveCount(0);   // (nothing older is held: nothing to ask for)
  // (each with its emoji, which a screen reader does not read out)
  await expect(page.getByRole("tab")).toHaveText(["📰Top stories", "🗽U.S.", "🌍World", "💼Business", "💻Technology", "🔬Science", "🩺Health", "⚽Sports", "🎬Entertainment"]);
  await expect(page.getByRole("tab", { name: "Sports", exact: true })).toBeVisible();
  await expect(page.getByText("Couldn't load the news just now. Please try again in a little while.")).toBeVisible();
  await expect(page.locator("main article")).toHaveCount(0);

  await page.getByRole("button", { name: /Filters/ }).click();
  await expect(page.getByLabel("Reliability")).toBeVisible();
  await page.getByLabel("Widely corroborated").check();
  await expect(page.getByText(/Showing 0 of 0 headlines/)).toBeVisible();

  await page.getByRole("tab", { name: "Science" }).click();
  await expect(page).toHaveURL(/\/news\?topic=science/);
  await expect(page.getByRole("tab", { name: "Science" })).toHaveAttribute("aria-selected", "true");
});

test("a news story shared into the app can be reported on, and attached as evidence for a claim", async ({ page }) => {
  await signInAsNewPerson(page, "reader");
  const story = "https://newsroom.example/harbour-bridge-reopens";
  // (as another app's "Share" hands it over: the link and its headline. There is no Debate kind of post to choose.)
  await page.goto(`/new?link=${encodeURIComponent(story)}&title=${encodeURIComponent("Harbour bridge reopens after two years")}`);
  await expect(page.getByText("About the news story:")).toContainText("Harbour bridge reopens after two years");
  await expect(page.getByRole("group", { name: "What are you posting?" }).getByRole("button")).toHaveText(["Report", "Footage", "Local issue"]);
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
