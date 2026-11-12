// Reporting with no connection, in a real browser with its network switched off: a report published from the editor
// is kept on the device with its photo and published by itself, once, when the connection returns; and a report
// written on the "You're offline" page waits on the device until it is finished in the editor.
import type { Page } from "@playwright/test";
import sharp from "sharp";

import { expect, signInAsNewPerson, test } from "./helpers";

const photo = () => sharp({ create: { width: 120, height: 80, channels: 3, background: "#2a6a4a" } }).png().toBuffer();

/** How many reports this browser is keeping. */
const kept = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const asked = indexedDB.open("wepeop-outbox", 1);
        asked.onupgradeneeded = () => asked.result.createObjectStore("items", { keyPath: "id" });
        asked.onerror = () => reject(asked.error);
        asked.onsuccess = () => {
          const count = asked.result.transaction("items").objectStore("items").count();
          count.onsuccess = () => resolve(count.result);
          count.onerror = () => reject(count.error);
        };
      }),
  );

test("a report published with no connection is kept on the device, and published once when the connection returns", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await signInAsNewPerson(page, "fieldhand");
  await page.goto("/new");
  await page.getByLabel("Headline").fill("Ferry not running");
  await page.getByLabel("What happened?").fill("The ferry did not run this morning. People were waiting at the quay.");
  await page.getByLabel(/Where\?/).fill("Harbour Row");

  // the signal goes
  await context.setOffline(true);
  await page.locator('input[type="file"]').setInputFiles({ name: "quay.png", mimeType: "image/png", buffer: await photo() });
  await page.getByRole("button", { name: "Upload without blurring" }).click();
  await expect(page.locator("[data-held-file]")).toContainText("quay.png (kept on this device");

  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByRole("button", { name: /ferry did not run this morning/ }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();

  // nothing is lost, and the page says where it is
  const receipt = page.locator("[data-outbox-receipt]");
  await expect(receipt.getByRole("heading", { name: "Saved on this device" })).toBeVisible();
  await expect(receipt).toContainText("published by itself as soon as WePeep is open and there is a connection");
  expect(await kept(page)).toBe(1);

  // the signal returns: it is sent without anyone doing anything
  await context.setOffline(false);
  await expect(receipt.getByRole("heading", { name: "Published" })).toBeVisible();
  await receipt.getByRole("link", { name: "See it" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ferry not running" })).toBeVisible();
  await expect(page.locator('main img:not([src^="/logo"])')).toHaveCount(1);   // its photo went with it
  await expect(page.locator("a.claim")).toHaveCount(1);                         // and the claim that was marked
  const published = new URL(page.url()).pathname;

  // what stays on the device is one line saying so, with no files
  await page.goto("/outbox");
  const line = page.locator('[data-outbox-item="sent"]');
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("Ferry not running");
  await line.getByRole("button", { name: "Clear this line" }).click();
  await expect(page.locator("[data-outbox-empty]")).toBeVisible();
  expect(await kept(page)).toBe(0);

  // Sent again with the same identifier (a device that never heard the first answer), it is the same post.
  const again = await page.evaluate(async () => {
    const send = async (clientId: string) => {
      const response = await fetch("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId, post: { type: "REPORT", headline: "Sent twice", body: "The same report, sent twice.", mediaIds: [], links: [], claims: [] } }),
      });
      return { status: response.status, url: ((await response.json()) as { url?: string }).url };
    };
    const clientId = `twice-${crypto.randomUUID()}`;
    return [await send(clientId), await send(clientId), await send("short")];
  });
  expect(again[0].status).toBe(201);
  expect(again[1].url).toBe(again[0].url);
  expect(again[0].url).not.toBe(published);
  expect(again[2].status).toBe(400);
  expect(errors).toEqual([]);
});

test("a report written on the offline page waits on the device, and is finished and published in the editor", async ({ page, context }) => {
  await signInAsNewPerson(page, "stringer");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  // opened with no connection: the offline page, where a report can still be written
  await context.setOffline(true);
  await page.goto("/discover").catch(() => undefined);
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await page.getByLabel("Headline").fill("Market fire");
  await page.getByLabel("What happened?").fill("A stall caught fire at the market at noon. Nobody was hurt.");
  await page.getByLabel(/Where\?/).fill("Quarry Lane");
  await page.locator("#files").setInputFiles({ name: "stall.png", mimeType: "image/png", buffer: await photo() });

  // the connection flickers back while it is half written: the page does not reload and throw it away
  await context.setOffline(false);
  await expect(page.getByText("You're back online. Save your report below first")).toBeVisible();
  await expect(page.getByLabel("Headline")).toHaveValue("Market fire");
  await context.setOffline(true);

  await page.getByRole("button", { name: "Save on this device" }).click();
  await expect(page.locator("#said")).toContainText("Saved on this device");
  await expect(page.locator("#saved-list li")).toHaveCount(1);
  await expect(page.locator("#saved-list li")).toContainText("Market fire");
  await expect(page.locator("#saved-list li")).toContainText("To check over and publish when you are back online, with 1 file.");

  // back online: the page that was asked for loads, and says a report is waiting. It has NOT been published.
  await context.setOffline(false);
  await expect(page.getByRole("navigation", { name: "App" })).toBeVisible();
  const notice = page.locator("[data-outbox-notice]");
  await expect(notice).toContainText("1 report written offline is waiting for you to finish.");
  await notice.getByRole("link", { name: "See the outbox" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Drafts" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Outbox" })).toBeVisible();
  const draft = page.locator('[data-outbox-item="draft"]');
  await expect(draft).toContainText("Market fire");

  // finished in the editor, where the face-blur step and the claims are
  await draft.getByRole("link", { name: "Finish and publish" }).click();
  await expect(page.getByLabel("Headline")).toHaveValue("Market fire");
  await expect(page.getByLabel("What happened?")).toHaveValue("A stall caught fire at the market at noon. Nobody was hurt.");
  await expect(page.getByLabel(/Where\?/)).toHaveValue("Quarry Lane");
  await expect(page.getByText("From the report you wrote offline: stall.png")).toBeVisible();
  await page.getByRole("button", { name: "Upload without blurring" }).click();
  await expect(page.getByRole("button", { name: "Add a photo, video or PDF" })).toBeEnabled();
  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Market fire" })).toBeVisible();
  await expect(page.locator('main img:not([src^="/logo"])')).toHaveCount(1);
  // published: no longer kept on the device, and nothing more is said about it
  expect(await kept(page)).toBe(0);
  await expect(page.locator("[data-outbox-notice]")).toHaveCount(0);
});

test("a file that reached the site, though the device never heard so, is not sent a second time", async ({ page, context }) => {
  test.setTimeout(420_000);
  await signInAsNewPerson(page, "retrier");
  await page.goto("/new");
  await page.getByLabel("Headline").fill("Bridge lights out");
  await page.getByLabel("What happened?").fill("The lights on the footbridge were out last night.");
  await context.setOffline(true);
  await page.locator('input[type="file"]').setInputFiles({ name: "bridge.png", mimeType: "image/png", buffer: await photo() });
  await page.getByRole("button", { name: "Upload without blurring" }).click();
  await expect(page.locator("[data-held-file]")).toContainText("bridge.png (kept on this device");
  await page.getByRole("button", { name: "Next: mark claims" }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.locator("[data-outbox-receipt]").getByRole("heading", { name: "Saved on this device" })).toBeVisible();

  // The connection returns. The file goes up and the site stores it, but the answer is lost on its way back: what
  // happens when the app is closed, or the page loaded again, while a clip is still going up.
  const seen = { sent: 0, asked: 0 };
  await page.route(
    (url) => url.pathname === "/api/media",
    async (route) => {
      if (route.request().method() === "GET") {
        seen.asked += 1;
        return route.fallback();
      }
      seen.sent += 1;
      if (seen.sent > 1) return route.fallback();
      await route.fetch();           // (the site has the file now)
      await route.abort("failed");   // (and the device is told nothing)
    },
  );
  await context.setOffline(false);
  await expect.poll(() => seen.sent, { timeout: 90_000 }).toBe(1);
  await page.waitForTimeout(3000);   // (the device has noted that the try did not come back)

  // Tried again, the device asks first whether the file arrived. It did: the report is published with it, and the
  // file is not sent again.
  await page.goto("/outbox");
  await page.locator('[data-outbox-item="waiting"]').getByRole("button", { name: "Send now" }).click();
  const line = page.locator('[data-outbox-item="sent"]');
  await expect(line).toContainText("Bridge lights out", { timeout: 120_000 });
  expect(seen.sent).toBe(1);
  expect(seen.asked).toBeGreaterThan(0);
  await line.getByRole("link", { name: "See it" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Bridge lights out" })).toBeVisible();
  await expect(page.locator('main img:not([src^="/logo"])')).toHaveCount(1);   // its photo, the one that went up the first time
});
