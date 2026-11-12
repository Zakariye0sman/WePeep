import type { Page } from "@playwright/test";

import { expect, openedAsTheApp, signInAsNewPerson, signOut, test } from "./helpers";

test("a message from a stranger is a request; accepted, the two talk as it happens, and each has their own view of it", async ({ page, browser }) => {
  test.setTimeout(480_000);   // (two people signed in at once, on a small machine)
  // two people, each on a device of their own: the reader on this page, the writer on another
  const reader = await signInAsNewPerson(page, "reader");
  const elsewhere = await browser.newContext({ baseURL: new URL(page.url()).origin });
  await openedAsTheApp(elsewhere);
  const theirs = await elsewhere.newPage();
  const writer = await signInAsNewPerson(theirs, "writer");
  const said = (on: Page) => on.getByRole("list", { name: "Messages" });

  // from a profile: the reader writes to someone who does not follow them. It is a request until it is accepted.
  await page.goto(`/u/${writer.username}`);
  await page.getByRole("link", { name: "Message", exact: true }).click();
  await expect(page.getByRole("heading", { name: "New message" })).toBeVisible();
  await page.getByLabel("Message", { exact: true }).fill("Did you see the footbridge report?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(/\/messages\/[a-z0-9]+$/);
  const conversation = new URL(page.url()).pathname;
  await expect(said(page)).toContainText("Did you see the footbridge report?");
  await expect(page.getByText("A request until they accept: you can send 2 more messages meanwhile.")).toBeVisible();

  // a news story, sent to the same person (this is where the News page's "send it to someone" leads)
  const story = "https://newsroom.example/harbour-bridge-reopens";
  await page.goto(`/messages/new?to=${writer.username}&url=${encodeURIComponent(story)}&title=${encodeURIComponent("Harbour bridge reopens after two years")}&source=${encodeURIComponent("Example Newsroom")}`);
  await expect(page.getByRole("heading", { name: "Send to someone" })).toBeVisible();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(conversation);
  await expect(page.getByRole("link", { name: "Harbour bridge reopens after two years" })).toHaveAttribute("href", story);

  // The writer: nothing is counted as waiting (a request is not an unread message), and it is under Requests. They
  // read it without the reader being told, and what came with it is held back until they accept.
  await theirs.goto("/");
  await expect(theirs.getByRole("link", { name: /^Inbox/ })).toBeVisible();
  await theirs.goto("/inbox");
  await expect(theirs.getByText("No conversations yet.")).toBeVisible();
  await theirs.getByRole("link", { name: /Message requests/ }).click();
  await theirs.getByRole("list", { name: "Requests" }).getByRole("link").click();
  await expect(said(theirs)).toContainText("Did you see the footbridge report?");
  await expect(theirs.getByText("Sent with a link: accept to see it.")).toBeVisible();
  await expect(theirs.getByRole("link", { name: "Harbour bridge reopens after two years" })).toHaveCount(0);
  await expect(theirs.getByRole("textbox", { name: "Message" })).toHaveCount(0);
  await expect(theirs.getByText("They are not told you have seen this.")).toBeVisible();
  await page.reload();
  await expect(said(page)).toContainText("Sent");
  await expect(said(page)).not.toContainText("Seen");

  // accepted: the story is there, and the reader's page says "Seen" without being asked again
  await theirs.getByRole("button", { name: "Accept" }).click();
  await expect(theirs).toHaveURL(conversation);
  await expect(theirs.getByRole("link", { name: "Harbour bridge reopens after two years" })).toHaveAttribute("href", story);
  await expect(said(page)).toContainText("Seen", { timeout: 60_000 });

  // the writer answers one message in particular; it arrives on the reader's page as it is sent, with what it answers
  await theirs.getByRole("listitem").filter({ hasText: "Did you see the footbridge report?" }).getByRole("link", { name: "Reply" }).click();
  await expect(theirs.getByText(/Answering .*Did you see the footbridge report\?/)).toBeVisible();
  await theirs.getByRole("textbox", { name: "Message" }).fill("I did. Thanks for the story: https://newsroom.example/more");
  await theirs.getByRole("button", { name: "Send" }).click();
  await expect(said(theirs)).toContainText("I did. Thanks for the story");
  const answer = said(page).getByRole("listitem").filter({ hasText: "I did. Thanks for the story" });
  await expect(answer).toBeVisible({ timeout: 60_000 });
  await expect(answer.locator(`a[href^="#m-"]`)).toContainText("Did you see the footbridge report?");
  await expect(answer.getByRole("link", { name: "https://newsroom.example/more" })).toHaveAttribute("rel", /noopener/);   // (an address in a message is a link)

  // each has their own view of it. The writer mutes it, and blocks and unblocks the reader, from its menu:
  const menu = theirs.locator("details", { has: theirs.locator('summary[aria-label="More about this conversation"]') });
  const inMenu = async (name: string) => {
    if (!(await menu.evaluate((element) => (element as HTMLDetailsElement).open))) await menu.locator("summary").click();
    await menu.getByRole("button", { name, exact: true }).click();
  };
  await inMenu("Mute");
  await expect(menu.getByRole("button", { name: "Unmute", exact: true })).toHaveCount(1);
  await inMenu("Unmute");
  await inMenu("Block");
  await expect(theirs.getByText("You have blocked this person.")).toBeVisible();
  await inMenu("Unblock");
  await expect(theirs.getByRole("textbox", { name: "Message" })).toBeVisible();

  // their conversations can be looked through, by what was said
  await theirs.goto("/messages");
  await theirs.getByRole("searchbox", { name: "Search your messages" }).fill("footbridge");
  await theirs.getByRole("searchbox", { name: "Search your messages" }).press("Enter");
  await expect(theirs.getByRole("list", { name: "Conversations" })).toContainText("Did you see the footbridge report?");
  await theirs.getByRole("searchbox", { name: "Search your messages" }).fill("no such words");
  await theirs.getByRole("searchbox", { name: "Search your messages" }).press("Enter");
  await expect(theirs.getByText("Nothing found for “no such words”.")).toBeVisible();

  // and deleted from the writer's own inbox: gone for them, kept by the reader
  await theirs.goto(conversation);
  await inMenu("Delete conversation");
  await expect(theirs).toHaveURL(/\/inbox$/);   // (conversations are listed in the Inbox)
  await expect(theirs.getByText("No conversations yet.")).toBeVisible();
  await page.reload();
  await expect(said(page)).toContainText("Did you see the footbridge report?");

  // signed out, and as somebody else, the conversation is not there to read
  await signOut(theirs);
  await theirs.goto(conversation);
  await expect(theirs).toHaveURL(/\/signin/);
  await signInAsNewPerson(theirs, "nosy");
  const response = await theirs.goto(conversation);
  expect(response?.status()).toBe(404);
  await theirs.goto("/messages");
  await expect(theirs.getByText("No conversations yet.")).toBeVisible();
  expect(reader.username).not.toBe(writer.username);
  await elsewhere.close();
});

test("the sign-in page, in the app, has the form, a way to create an account, and the policies under it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/signin");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to WePeep" })).toBeVisible();
  // the ways in: a link by email, and Google and Apple where the site has been set up for them
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Apple" })).toBeVisible();
  await expect(page.getByRole("region", { name: "About WePeep" }).getByText(/Reach is earned\s*by evidence\./)).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);   // no bar above the form
  // what signing in means, with the policies to read, under the form (the website's footer is not in the app)
  const meaning = page.getByText(/By signing in you agree to the/);
  for (const policy of ["Terms of Service", "Privacy Policy", "Cookie Policy"]) await expect(meaning.getByRole("link", { name: policy })).toBeVisible();
  // no picture that is not a real one: the only pictures are the site's own logo, icon and name, and what has been
  // posted (beside the form, "On WePeep today")
  await expect(page.locator('main img:not([src^="/logo"]):not([src^="/icons/"]):not([src="/wordmark.png"]):not([src^="/media/"])')).toHaveCount(0);

  await page.getByRole("link", { name: "Create new account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Create your WePeep account" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a link to get started" })).toBeVisible();
  await page.getByRole("link", { name: "I already have an account" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to WePeep" })).toBeVisible();
});
