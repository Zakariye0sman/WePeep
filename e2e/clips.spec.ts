// Clips, in a real browser with a stand-in camera (the browser's own test picture, in place of a real lens): the
// app's round button opens the camera; a clip is recorded, looked over and posted; the feed is on the screen at once
// while the clip is sent behind it; and it is there for the person who made it and for a visitor on the website.
import { expect, signInAsNewPerson, test } from "./helpers";

test("the app's round button opens the camera: a clip is recorded, posted in the background, and is in the feed", async ({ page, browser }, testInfo) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await signInAsNewPerson(page, "filmer", { place: "Mill Street" });

  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Report" }).click();
  await expect(page).toHaveURL(/\/capture$/);
  const record = page.getByRole("button", { name: "Record", exact: true });
  await expect(record).toBeEnabled();   // the camera is on
  await expect(page.getByRole("timer")).toHaveText("Up to 60s");
  await page.screenshot({ path: testInfo.outputPath("clip-1-camera.png") });

  // a tap starts it, and a tap stops it
  await record.click();
  const stop = page.getByRole("button", { name: "Stop recording" });
  await expect(stop).toBeVisible();
  await expect(page.getByRole("timer")).toContainText("left");
  await page.waitForTimeout(3000);
  // the camera gives a picture as well as sound, all the while
  expect(await page.evaluate(() => ((document.querySelector("[data-capture] video") as HTMLVideoElement).srcObject as MediaStream).getTracks().map((track) => `${track.kind} ${track.readyState}`).sort())).toEqual(["audio live", "video live"]);
  await stop.click();

  // the clip, to look over: what it shows, and where (the person's own place, already filled in)
  await expect(page.getByLabel("What does it show?")).toBeVisible();
  await expect(page.getByLabel(/Where\?/)).toHaveValue("Mill Street");
  await expect(page.getByRole("button", { name: "Blur faces first" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("clip-2-review.png") });
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByText("Say in a line what this shows.")).toBeVisible();
  await page.getByLabel("What does it show?").fill("The bus shelter on Mill Street is down.");
  await page.getByRole("button", { name: "Post", exact: true }).click();

  // the feed is on the screen at once; the clip is sent behind it, and then it is there
  await expect(page).toHaveURL(/\/clips$/);
  const clip = page.locator("[data-clip]").filter({ hasText: "The bus shelter on Mill Street is down." });
  await expect(clip).toBeVisible({ timeout: 180_000 });
  await expect(clip.getByRole("link", { name: "Mill Street" })).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: testInfo.outputPath("clip-3-feed.png") });
  await expect(page.locator("[data-outbox-notice]")).toHaveCount(0);   // (sent: nothing is waiting on the device)
  // it plays by itself, with no sound until it is asked for
  await expect.poll(() => clip.locator("video").evaluate((video: HTMLVideoElement) => !video.paused && video.readyState >= 2 && video.currentTime > 0), { timeout: 60_000 }).toBe(true);
  expect(await clip.locator("video").evaluate((video: HTMLVideoElement) => video.muted)).toBe(true);
  await clip.getByRole("button", { name: "Turn the sound on" }).click();
  expect(await clip.locator("video").evaluate((video: HTMLVideoElement) => video.muted)).toBe(false);

  // a like, without leaving the feed
  await clip.getByRole("button", { name: "Like", exact: true }).click();
  await expect(clip.getByRole("button", { name: "Take back your like" })).toHaveText("1");

  // a clip is a post like any other: its page has the video, and room for evidence and replies
  await clip.getByRole("link", { name: "Open the report" }).click();
  await expect(page).toHaveURL(/\/post\//);
  await expect(page.locator("main video")).toHaveCount(1);
  await expect(page.getByText("The bus shelter on Mill Street is down.").first()).toBeVisible();

  // the camera's other ways out: a written report, and closing it
  await page.goto("/capture");
  await page.getByRole("link", { name: "Write a report" }).click();
  await expect(page.getByLabel("What happened?")).toBeVisible();
  await page.goto("/capture");
  await page.getByRole("link", { name: "Close the camera" }).click();
  await expect(page).toHaveURL(/\/clips$/);

  // a visitor on the website: the clip is there to watch, in the menu's "Clips", with nothing to act with
  const elsewhere = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 1280, height: 800 } });
  const visitor = await elsewhere.newPage();
  await visitor.goto("/");
  await visitor.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Clips" }).click();
  await expect(visitor.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Clips" })).toHaveAttribute("aria-current", "page");
  const seen = visitor.locator("[data-clip]").filter({ hasText: "The bus shelter on Mill Street is down." });
  await expect(seen).toBeVisible();
  await expect(seen.getByRole("button", { name: "Like", exact: true })).toBeHidden();
  await expect(seen.getByRole("button", { name: "Turn the sound on" })).toBeVisible();
  await visitor.screenshot({ path: testInfo.outputPath("clip-4-website.png") });
  // ...and the camera is the app's: the website does not open it
  await visitor.goto("/capture");
  await expect(visitor).toHaveURL(/\/clips$/);
  await elsewhere.close();
  expect(errors).toEqual([]);
});
