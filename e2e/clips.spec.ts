// Clips, in a real browser with a stand-in camera (the browser's own test picture, in place of a real lens): the
// app's camera icon opens the camera; a clip is recorded (held, and let go of), looked over and posted; the feed is on the screen at once while the clip is sent behind it; and it is there for the person who made
// it and for a visitor on the website. A tap takes a picture, which is posted and shown the same way.
// Beside it: its comments in a panel from the side (written, answered, liked), reporting it, and someone else's repost.
import pg from "pg";

import { E2E_DATABASE_URL, expect, signInAsNewPerson, signOut, test } from "./helpers";

test("the app's camera icon opens the camera: a clip is recorded, posted in the background, and is in the feed", async ({ page, browser }, testInfo) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  const filmer = await signInAsNewPerson(page, "filmer", { place: "Mill Street" });

  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Report something" }).click();
  await expect(page).toHaveURL(/\/capture$/);
  const record = page.getByRole("button", { name: "Take a picture, or hold to record" });
  await expect(page.locator("[data-capture]")).toHaveAttribute("data-capture", "ready");   // the camera is on (anything else here says why it is not)
  await expect(record).toBeEnabled();
  await expect(page.getByRole("timer")).toHaveCount(0);   // (no clock until it records, and how long a clip may be is never shown)
  await page.screenshot({ path: testInfo.outputPath("clip-1-camera.png") });

  // a hold records, and letting go ends it
  const box = (await record.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
  await expect(page.getByRole("timer")).toHaveText(/^0:0\d$/);   // how long it has been recording, never what is left
  await page.waitForTimeout(3000);
  // the camera gives a picture as well as sound, all the while
  expect(await page.evaluate(() => ((document.querySelector("[data-capture] video") as HTMLVideoElement).srcObject as MediaStream).getTracks().map((track) => `${track.kind} ${track.readyState}`).sort())).toEqual(["audio live", "video live"]);
  await page.mouse.up();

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

  // its comments, in a panel that comes in from the side: write one, like it (one's own), and answer it
  const comments = clip.getByRole("button", { name: "Comments", exact: true });
  await expect(comments).toHaveText("");   // (no "0" under a new clip: only what there is)
  await comments.click();
  const panel = page.getByRole("dialog", { name: /^Comments/ });
  await expect(panel.getByText("No comments yet.")).toBeVisible();
  await panel.getByLabel("Your comment").fill("Is the road past it still open?");
  await panel.getByRole("button", { name: "Post", exact: true }).click();
  const first = panel.locator("[data-comment]").filter({ hasText: "Is the road past it still open?" });
  await expect(first).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Comments (1)" })).toBeVisible();
  await expect(panel.getByLabel("Your comment")).toHaveValue("");
  await first.getByRole("button", { name: "Like this comment" }).click();
  await expect(first.getByRole("button", { name: "Take back your like" })).toHaveText("1");
  await first.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(panel.getByText(/^Replying to /)).toBeVisible();
  await panel.getByLabel("Your comment").fill("It is, on foot.");
  await panel.getByRole("button", { name: "Post", exact: true }).click();
  await expect(panel.locator("[data-comment]").filter({ hasText: "It is, on foot." })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Comments (2)" })).toBeVisible();
  await page.waitForTimeout(600);   // (the panel has finished coming in)
  await page.screenshot({ path: testInfo.outputPath("clip-5-comments.png") });
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(panel).toBeHidden();
  await expect(comments).toHaveText("2");

  // nobody reposts or reports their own clip: neither is in its "…" (someone else reports it, below)
  await clip.getByRole("button", { name: "More" }).click();
  const more = page.getByRole("dialog").filter({ hasText: "Clear mode" });
  await expect(more.getByRole("button", { name: "Repost" })).toHaveCount(0);
  await expect(more.getByRole("button", { name: "Report this clip" })).toHaveCount(0);
  await more.getByRole("button", { name: "Cancel" }).click();

  // a clip is a post like any other: its page (Sources, down the side) has the video, and room for evidence and replies
  await clip.getByRole("link", { name: "Sources and context" }).click();
  await expect(page).toHaveURL(/\/post\//);
  await expect(page.locator("main video")).toHaveCount(1);
  await expect(page.getByText("The bus shelter on Mill Street is down.").first()).toBeVisible();

  // the camera's other ways out: a written report, and closing it
  await page.goto("/capture");
  await page.getByRole("link", { name: "Write a report" }).click();
  await expect(page.getByLabel("What happened?")).toBeVisible();
  await page.goto("/capture");
  await page.getByRole("link", { name: "Close the camera" }).click();
  await expect(page).not.toHaveURL(/\/capture$/);

  // a visitor on the website: the clip is there to watch, in the menu's "Clips", with nothing to act with
  const elsewhere = await browser.newContext({ baseURL: new URL(page.url()).origin, viewport: { width: 1280, height: 800 } });
  const visitor = await elsewhere.newPage();
  // (Breaking carries an account's reports once it is a day old, lib/posts/queries.ts: this one is made older for it)
  const database = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await database.connect();
  await database.query(`UPDATE "User" SET "createdAt" = now() - interval '2 days' WHERE username = $1`, [filmer.username]);
  await database.end();
  await visitor.goto("/");
  // on Home the clip's card has the video itself, and it behaves as in the feeds people know: in front of the reader
  // it plays by itself, without sound, and the space bar pauses it and plays it again
  const onCard = visitor.locator("main article video");
  await expect(onCard).toHaveCount(1);
  // (in front of the reader: other tests' posts may be above it)
  await onCard.scrollIntoViewIfNeeded();
  const cardPlaying = () => onCard.evaluate((video: HTMLVideoElement) => !video.paused);
  await expect.poll(cardPlaying, { timeout: 60_000 }).toBe(true);
  expect(await onCard.evaluate((video: HTMLVideoElement) => video.muted)).toBe(true);
  await visitor.keyboard.press("Space");
  await expect.poll(cardPlaying).toBe(false);
  await visitor.waitForTimeout(1200);
  expect(await cardPlaying()).toBe(false);   // (stopped by the reader, it stays stopped)
  await visitor.keyboard.press("Space");
  await expect.poll(cardPlaying).toBe(true);
  await visitor.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Clips" }).click();
  await expect(visitor.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Clips" })).toHaveAttribute("aria-current", "page");
  const seen = visitor.locator("[data-clip]").filter({ hasText: "The bus shelter on Mill Street is down." });
  await expect(seen).toBeVisible();
  await expect(seen.getByRole("button", { name: "Like", exact: true })).toBeHidden();
  await expect(seen.getByRole("button", { name: "Repost", exact: true })).toBeHidden();
  await expect(seen.getByRole("button", { name: "Report this clip" })).toBeHidden();
  await expect(seen.getByRole("button", { name: "Turn the sound on" })).toBeVisible();
  await visitor.screenshot({ path: testInfo.outputPath("clip-4-website.png") });
  // on a keyboard: the space bar pauses the clip and plays it again; the arrows go from clip to clip
  const playing = () => seen.locator("video").evaluate((video: HTMLVideoElement) => !video.paused);
  await expect.poll(playing, { timeout: 60_000 }).toBe(true);
  await visitor.keyboard.press("Space");
  await expect.poll(playing).toBe(false);
  await visitor.keyboard.press("Space");
  await expect.poll(playing).toBe(true);
  await visitor.keyboard.press("ArrowDown");   // (the only clip there is: nowhere to go, and nothing breaks)
  await visitor.keyboard.press("ArrowUp");
  await expect(seen).toBeVisible();

  // the comments can be read there, and that is all. On a wide screen they are a column beside the clip: the clip
  // moves over to make room, and nothing covers it
  const alone = (await seen.boundingBox())!;
  await seen.getByRole("button", { name: "Comments", exact: true }).click();
  const read = visitor.getByRole("complementary", { name: /^Comments/ });
  await expect(read.getByText("Is the road past it still open?")).toBeVisible();
  await expect(visitor.getByRole("dialog")).toHaveCount(0);
  await expect(seen.getByRole("button", { name: "Comments", exact: true })).toHaveAttribute("aria-expanded", "true");
  await expect(async () => {
    const [clipNow, column] = [(await seen.boundingBox())!, (await read.boundingBox())!];
    expect(clipNow.x).toBeLessThan(alone.x - 50);
    expect(column.x).toBeGreaterThanOrEqual(clipNow.x + clipNow.width);
    expect(Math.abs(column.height - clipNow.height)).toBeLessThan(4);
  }).toPass();
  // (and the space bar still belongs to the clip, though the button that opened the comments was the last thing pressed)
  await visitor.keyboard.press("Space");
  await expect.poll(playing).toBe(false);
  await expect(read).toBeVisible();
  await visitor.keyboard.press("Space");
  await expect.poll(playing).toBe(true);
  // (a reply waits under its comment until asked for, as in the apps people know)
  await read.getByRole("button", { name: "View 1 reply" }).click();
  await expect(read.getByText("It is, on foot.")).toBeVisible();
  await expect(read.getByText("1 like", { exact: true })).toBeVisible();
  await expect(read.getByLabel("Your comment")).toBeHidden();
  await expect(read.getByRole("button", { name: "Like this comment" })).toBeHidden();
  await expect(read.getByRole("button", { name: "Reply", exact: true }).first()).toBeHidden();
  await visitor.waitForTimeout(600);
  await visitor.screenshot({ path: testInfo.outputPath("clip-7-website-comments.png") });
  await read.getByRole("button", { name: "Close", exact: true }).click();
  await expect(read).toBeHidden();
  // ...and the camera is the app's: the website does not open it
  await visitor.goto("/capture");
  await expect(visitor.locator("[data-in-the-app]")).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Take a picture, or hold to record" })).toBeHidden();
  await elsewhere.close();

  // someone else, in the app: they repost it, like the first person's comment, and answer it
  await signOut(page);
  const passer = await signInAsNewPerson(page, "passer");
  await page.goto("/clips");
  const theirs = page.locator("[data-clip]").filter({ hasText: "The bus shelter on Mill Street is down." });
  await theirs.getByRole("button", { name: "More" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Repost" }).click();
  // (it is not confirmed yet: passing it on is asked about first, as anything unconfirmed is)
  await page.getByRole("button", { name: "Repost anyway" }).click();
  await expect(page.getByText("Reposted: it is on your profile now")).toBeVisible();
  await theirs.getByRole("button", { name: "Comments", exact: true }).click();
  const others = page.getByRole("dialog", { name: /^Comments/ });
  const asked = others.locator("[data-comment]").filter({ hasText: "Is the road past it still open?" });
  await asked.getByRole("button", { name: "Like this comment" }).click();
  await expect(asked.getByRole("button", { name: "Take back your like" })).toHaveText("2");
  await asked.getByRole("button", { name: "Reply", exact: true }).click();
  await others.getByLabel("Your comment").fill("Thanks for filming it.");
  await others.getByRole("button", { name: "Post", exact: true }).click();
  await expect(others.locator("[data-comment]").filter({ hasText: "Thanks for filming it." })).toBeVisible();
  await expect(others.getByRole("heading", { name: "Comments (3)" })).toBeVisible();
  await others.getByRole("button", { name: "Close", exact: true }).click();
  // anyone else signed in can report it, under the same five rules as any post
  await theirs.getByRole("button", { name: "More" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Report this clip" }).click();
  const report = page.getByRole("dialog", { name: "Report this clip" });
  await report.getByLabel("What is wrong with it?").selectOption("SPAM");
  await report.getByLabel("What should a moderator know?").fill("A test of reporting a clip from the feed.");
  await page.screenshot({ path: testInfo.outputPath("clip-6-report.png") });
  await report.getByRole("button", { name: "Report", exact: true }).click();
  await expect(report.getByRole("status")).toContainText("Flagged");
  await report.getByRole("button", { name: "Close", exact: true }).click();
  await expect(report).toBeHidden();
  await expect(theirs).toBeVisible();   // (still in the feed, at the same place)
  // what they reposted is on their profile, under Reposts (the profile's third tab since 6 November 2026), saying so
  await page.goto(`/u/${passer.username}?tab=reposts`);
  await expect(page.getByText("Reposted by")).toBeVisible();
  await expect(page.getByRole("link", { name: "The bus shelter on Mill Street is down." })).toBeVisible();

  // a tap takes a picture: it is looked over and posted the same way, and is in the feed as a picture. With the flash on,
  // the camera facing the person (it has no light of its own) is lit by the screen, white for the moment of the picture
  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Report something" }).click();
  await expect(page.locator("[data-capture]")).toHaveAttribute("data-capture", "ready");
  const flash = page.getByRole("button", { name: "Flash" });
  await expect(flash).toHaveAttribute("aria-pressed", "false");   // (off as the camera opens)
  await flash.click();
  await expect(flash).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => {
    const seen = window as unknown as { litByScreen: boolean };
    seen.litByScreen = false;
    new MutationObserver(() => {
      if (document.querySelector("[data-screen-light]")) seen.litByScreen = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("button", { name: "Take a picture, or hold to record" }).click();
  await expect(page.getByRole("img", { name: "Your picture" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { litByScreen: boolean }).litByScreen)).toBe(true);
  await expect.poll(() => page.getByRole("img", { name: "Your picture" }).evaluate((image: HTMLImageElement) => image.naturalWidth * image.naturalHeight)).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Blur faces first" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("clip-8-picture.png") });
  await page.getByLabel("What does it show?").fill("The new crossing on Mill Street.");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page).toHaveURL(/\/clips$/);
  const still = page.locator("[data-clip]").filter({ hasText: "The new crossing on Mill Street." });
  await expect(still).toBeVisible({ timeout: 180_000 });
  const shown = still.locator('img[src^="/media/"]:not([src$="/small"])');
  await expect(shown).toHaveCount(1);
  await expect.poll(() => shown.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0), { timeout: 60_000 }).toBe(true);
  await expect(still.getByRole("button", { name: "Turn the sound on" })).toHaveCount(0);   // (a picture has no sound)
  await page.screenshot({ path: testInfo.outputPath("clip-9-picture-feed.png") });
  expect(errors).toEqual([]);
});

/** What the page asked of the camera, and of the recorder, as the test's own note-taker saw it (set up below). */
type Noted = { asks: { video: { facingMode: { ideal: string }; width: { ideal: number }; height: { ideal: number } } }[]; zooms: number[]; recorded: string[]; zoom: { min: number; max: number; step: number } | null; torch: boolean; lights: boolean[] };

test("the camera opens looking at the person, shows the whole picture, zooms, and turns round on a double tap", async ({ page }, testInfo) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  // A note-taker between the page and the camera: what was asked of it, and what the recorder was given. And
  // stand-ins for a camera's own zoom and its own light, which the browser's stand-in camera does not have: none at
  // first (as on a phone that gives a page neither), then ones the test switches on.
  await page.addInitScript(() => {
    const noted = { asks: [] as unknown[], zooms: [] as number[], recorded: [] as string[], zoom: null as { min: number; max: number; step: number } | null, torch: false, lights: [] as boolean[] };
    (window as unknown as { noted: typeof noted }).noted = noted;
    const devices = navigator.mediaDevices;
    if (devices) {
      const ask = devices.getUserMedia.bind(devices);
      devices.getUserMedia = (wanted) => {
        noted.asks.push(JSON.parse(JSON.stringify(wanted ?? null)));
        return ask(wanted);
      };
    }
    if (typeof MediaStreamTrack !== "undefined") {
      const track = MediaStreamTrack.prototype;
      const { getCapabilities, getSettings, applyConstraints } = track;
      const set = new WeakMap<MediaStreamTrack, number>();
      track.getCapabilities = function () {
        const real = { ...getCapabilities.call(this) } as Record<string, unknown>;
        delete real.zoom;
        delete real.torch;
        if (this.kind !== "video") return real as MediaTrackCapabilities;
        return { ...real, ...(noted.zoom ? { zoom: noted.zoom } : {}), ...(noted.torch ? { torch: true } : {}) } as MediaTrackCapabilities;
      };
      track.getSettings = function () {
        const real = { ...getSettings.call(this) } as Record<string, unknown>;
        delete real.zoom;
        return (this.kind === "video" && noted.zoom ? { ...real, zoom: set.get(this) ?? noted.zoom.min } : real) as MediaTrackSettings;
      };
      track.applyConstraints = function (wanted) {
        const asked = (wanted as { advanced?: { zoom?: number; torch?: boolean }[] } | undefined)?.advanced?.[0];
        const zoom = asked?.zoom;
        const torch = asked?.torch;
        if (typeof zoom !== "number" && typeof torch !== "boolean") return applyConstraints.call(this, wanted);
        if (typeof torch === "boolean" && !noted.torch) return Promise.reject(new DOMException("This camera has no light.", "OverconstrainedError"));
        if (typeof zoom === "number" && !noted.zoom) return Promise.reject(new DOMException("This camera has no zoom.", "OverconstrainedError"));
        if (typeof torch === "boolean") noted.lights.push(torch);
        if (typeof zoom === "number") {
          noted.zooms.push(zoom);
          set.set(this, zoom);
        }
        return Promise.resolve();
      };
    }
    if (typeof MediaRecorder !== "undefined") {
      const start = MediaRecorder.prototype.start;
      MediaRecorder.prototype.start = function (...how) {
        noted.recorded.push(this.stream.getVideoTracks()[0]?.constructor.name ?? "nothing");
        return start.apply(this, how);
      };
    }
  });
  const noted = () => page.evaluate(() => (window as unknown as { noted: Noted }).noted);
  await signInAsNewPerson(page, "zoomer");

  await page.getByRole("navigation", { name: "App" }).getByRole("link", { name: "Report something" }).click();
  const camera = page.locator("[data-capture]");
  const picture = camera.locator("video");
  const drawn = () => picture.evaluate((video: HTMLVideoElement) => getComputedStyle(video).transform);
  await expect(camera).toHaveAttribute("data-capture", "ready");

  // it looks at the person holding it, and the picture was asked for the long way round (see lib/media/camera.ts)
  await expect(camera).toHaveAttribute("data-facing", "user");
  const first = (await noted()).asks.at(-1)!;
  expect(first.video.facingMode.ideal).toBe("user");
  expect(first.video.width.ideal).toBeGreaterThan(first.video.height.ideal);
  // the whole picture is on the screen, in its own shape, as a mirror would show it
  await expect(async () => {
    const seen = await picture.evaluate((video: HTMLVideoElement) => {
      const box = video.getBoundingClientRect();
      return { own: video.videoWidth / video.videoHeight, shown: box.width / box.height, left: box.left, top: box.top, right: box.right, bottom: box.bottom, wide: window.innerWidth, tall: window.innerHeight };
    });
    expect(Math.abs(seen.shown - seen.own)).toBeLessThan(0.02);
    expect(seen.left).toBeGreaterThanOrEqual(-0.5);
    expect(seen.top).toBeGreaterThanOrEqual(-0.5);
    expect(seen.right).toBeLessThanOrEqual(seen.wide + 0.5);
    expect(seen.bottom).toBeLessThanOrEqual(seen.tall + 0.5);
    expect(Math.max(seen.right - seen.left - seen.wide, seen.bottom - seen.top - seen.tall)).toBeGreaterThan(-1);   // (as large as the screen can hold)
  }).toPass();
  expect(await drawn()).toBe("matrix(-1, 0, 0, 1, 0, 0)");

  // --- a camera with no zoom of its own: the picture is enlarged, on the screen and in what is recorded
  const zoom = page.getByRole("group", { name: "Zoom" });
  const closer = zoom.getByRole("button", { name: "Zoom in" });
  const wider = zoom.getByRole("button", { name: "Zoom out" });
  await expect(zoom).toContainText("1×");
  await expect(wider).toBeDisabled();
  await closer.click();
  await closer.click();
  await expect(zoom).toContainText("2×");
  expect(await drawn()).toBe("matrix(-2, 0, 0, 2, 0, 0)");
  await page.screenshot({ path: testInfo.outputPath("camera-1-enlarged.png") });
  // (on a keyboard: the key held down records, and it goes on after the key is let go, until it is pressed again)
  await page.getByRole("button", { name: "Take a picture, or hold to record" }).focus();
  await page.keyboard.down("Enter");
  await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
  await page.keyboard.up("Enter");
  await expect(page.locator("[data-shutter]")).toHaveAttribute("data-shutter", "locked");
  await expect(closer).toBeDisabled();   // (an enlarged picture stays as it is until the recording ends)
  await page.waitForTimeout(2500);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("What does it show?")).toBeVisible();
  expect((await noted()).recorded).toEqual(["CanvasCaptureMediaStreamTrack"]);   // (the enlarged picture, not the camera as it comes)
  // what was recorded is a video with a picture, of the camera's own size
  await expect.poll(() => page.getByLabel("Your clip").evaluate((video: HTMLVideoElement) => video.videoWidth * video.videoHeight)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Retake" }).click();
  await expect(camera).toHaveAttribute("data-capture", "ready");
  await expect(zoom).toContainText("1×");

  // --- the camera is taken away while the screen is open (as a phone does when another app wants it): it is asked
  // for again, and the screen is a camera once more
  const asksBefore = (await noted()).asks.length;
  await picture.evaluate((video: HTMLVideoElement) => (video.srcObject as MediaStream).getVideoTracks()[0].dispatchEvent(new Event("ended")));
  await expect.poll(async () => (await noted()).asks.length).toBe(asksBefore + 1);
  await expect(camera).toHaveAttribute("data-capture", "ready");
  expect(await picture.evaluate((video: HTMLVideoElement) => (video.srcObject as MediaStream).getTracks().map((track) => `${track.kind} ${track.readyState}`).sort())).toEqual(["audio live", "video live"]);

  // --- two taps on the picture turn the camera round, and two more turn it back
  await picture.dblclick();
  await expect(camera).toHaveAttribute("data-facing", "environment");
  await expect(camera).toHaveAttribute("data-capture", "ready");
  expect((await noted()).asks.at(-1)!.video.facingMode.ideal).toBe("environment");
  expect(await drawn()).toBe("matrix(1, 0, 0, 1, 0, 0)");   // (no mirror for the camera that looks away)
  await expect(page.getByRole("button", { name: "Flash" })).toHaveCount(0);   // (it has no light of its own here: no flash)

  // --- a camera with a zoom of its own: the camera is asked, and the picture is left alone
  await page.evaluate(() => {
    (window as unknown as { noted: Noted }).noted.zoom = { min: 1, max: 5, step: 0.1 };
  });
  await picture.dblclick();
  await expect(camera).toHaveAttribute("data-facing", "user");
  await expect(camera).toHaveAttribute("data-capture", "ready");
  await closer.click();
  await expect(zoom).toContainText("1.5×");
  await expect.poll(async () => (await noted()).zooms).toEqual([1.5]);
  expect(await drawn()).toBe("matrix(-1, 0, 0, 1, 0, 0)");
  // two fingers moving apart to twice the distance: twice as close (and fingers lifting from a pinch are not taps)
  await picture.evaluate((video: HTMLVideoElement) => {
    const finger = (type: string, pointerId: number, clientX: number) => video.dispatchEvent(new PointerEvent(type, { pointerId, pointerType: "touch", clientX, clientY: 400, bubbles: true }));
    finger("pointerdown", 21, 100);
    finger("pointerdown", 22, 200);
    finger("pointermove", 22, 250);
    finger("pointermove", 22, 300);
    finger("pointerup", 22, 300);
    finger("pointerup", 21, 100);
  });
  await expect(zoom).toContainText("3×");
  await expect.poll(async () => (await noted()).zooms.at(-1)).toBe(3);
  await expect(camera).toHaveAttribute("data-facing", "user");
  // and it zooms while recording, which is made from the camera as it comes. A finger that moves off while holding
  // the button leaves it recording by itself (while the finger holds it, the lock takes the zoom's place; once it is
  // recording by itself, the zoom is back), until a tap ends it.
  const at = (await page.getByRole("button", { name: "Take a picture, or hold to record" }).boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
  await expect(zoom).toBeHidden();
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2 - 80, { steps: 5 });   // (up, towards the lock)
  await page.mouse.up();
  await expect(page.locator("[data-shutter]")).toHaveAttribute("data-shutter", "locked");
  await page.waitForTimeout(1000);
  await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();   // (still recording, with no finger on it)
  await expect(zoom).toBeVisible();
  await wider.click();
  await expect(zoom).toContainText("2.5×");
  await expect.poll(async () => (await noted()).zooms.at(-1)).toBe(2.5);
  await picture.dblclick();   // (not while recording: the camera stays where it is)
  await page.waitForTimeout(1500);
  await expect(camera).toHaveAttribute("data-facing", "user");
  await page.getByRole("button", { name: "Stop recording" }).click();
  await expect(page.getByLabel("What does it show?")).toBeVisible();
  expect((await noted()).recorded.at(-1)).toBe("MediaStreamTrack");

  // --- the flash, on the camera that looks away, with a light of its own: never lit while only looking; lit from the
  // start of a recording to its end; and lit for a moment for a picture
  await page.getByRole("button", { name: "Retake" }).click();
  await expect(camera).toHaveAttribute("data-capture", "ready");
  await page.evaluate(() => {
    (window as unknown as { noted: Noted }).noted.torch = true;
  });
  await picture.dblclick();
  await expect(camera).toHaveAttribute("data-facing", "environment");
  await expect(camera).toHaveAttribute("data-capture", "ready");
  const flash = page.getByRole("button", { name: "Flash" });
  await expect(flash).toBeVisible();
  await flash.click();
  await expect(flash).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(800);
  expect((await noted()).lights).toEqual([]);
  const middle = (await page.getByRole("button", { name: "Take a picture, or hold to record" }).boundingBox())!;
  await page.mouse.move(middle.x + middle.width / 2, middle.y + middle.height / 2);
  await page.mouse.down();
  await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
  await expect.poll(async () => (await noted()).lights).toEqual([true]);
  await page.waitForTimeout(1500);
  await page.mouse.up();
  await expect(page.getByLabel("What does it show?")).toBeVisible();
  await expect.poll(async () => (await noted()).lights).toEqual([true, false]);
  await page.getByRole("button", { name: "Retake" }).click();
  await expect(camera).toHaveAttribute("data-capture", "ready");
  await expect(flash).toHaveAttribute("aria-pressed", "true");   // (the choice stays while the screen is open)
  await page.getByRole("button", { name: "Take a picture, or hold to record" }).click();
  await expect(page.getByRole("img", { name: "Your picture" })).toBeVisible();
  expect((await noted()).lights).toEqual([true, false, true, false]);
  expect(errors).toEqual([]);
});
