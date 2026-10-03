// Blurring faces in a video, in a real browser: mark an area on a frame, upload, wait while the site blurs it, publish.
// The video is made here (a test pattern, no sound); the browser is muted anyway.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "@playwright/test";
import ffmpegPath from "ffmpeg-static";

import { signInAsNewPerson } from "./helpers";

test("a reporter marks a face in a video, and only the blurred video is published", async ({ page }) => {
  const work = mkdtempSync(path.join(tmpdir(), "prosophic-e2e-video-"));
  const file = path.join(work, "street.mp4");
  const made = spawnSync(ffmpegPath as string, ["-hide_banner", "-y", "-f", "lavfi", "-i", "testsrc2=duration=2:size=320x240:rate=15", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", file]);
  expect(made.status, made.stderr?.toString().slice(-400)).toBe(0);
  const video = readFileSync(file);
  rmSync(work, { recursive: true, force: true });

  await signInAsNewPerson(page, "filmer");
  await page.goto("/new?type=FOOTAGE");
  await page.locator('input[type="file"]').setInputFiles({ name: "street.mp4", mimeType: "video/mp4", buffer: video });

  // the face-blur step, before anything is uploaded
  await expect(page.getByText("Blur faces", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Position in the video")).toBeEnabled();
  const frame = page.getByLabel("A frame of the video. Drag over a face to blur it.");
  await frame.scrollIntoViewIfNeeded();   // (dragging with the mouse does not scroll the page by itself)
  const box = (await frame.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.65, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByText("1 area will be blurred.")).toBeVisible();
  await page.getByRole("button", { name: "Blur these areas and upload" }).click();

  // the site blurs it in the background; it cannot be published before then
  await expect(page.getByText(/street\.mp4 \(blurring faces/)).toBeVisible();
  await page.getByLabel("What does it show?").fill("Traffic on the high street this morning.");
  await expect(page.getByRole("button", { name: "Next: mark claims" })).toBeDisabled();
  await expect(page.getByText("street.mp4 (faces blurred)")).toBeVisible({ timeout: 90_000 });

  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Faces were blurred by the reporter.")).toBeVisible();
  const source = await page.locator("figure video").getAttribute("src");
  const served = await page.request.get(source!);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toBe("video/mp4");
});
