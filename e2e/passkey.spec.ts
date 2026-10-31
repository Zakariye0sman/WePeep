// Passkeys in a real browser (docs/features/safety.md): what tests/passkeys.test.ts cannot reach, the browser's own prompt,
// @simplewebauthn/browser, and the cookies set by the server functions. Chromium's virtual authenticator stands in for a
// phone's fingerprint, and it is a real ceremony with a real key on it. It is not a real phone, so an iPhone and an
// Android phone are still to be tried by hand.
import type { BrowserContext, Page } from "@playwright/test";
import pg from "pg";

import { E2E_DATABASE_URL, expect, signedIn, signInAsNewPerson, signOut, test } from "./helpers";

/** A phone's passkey store, on this browser tab. */
async function fingerprintReader(context: BrowserContext, page: Page, verified = true) {
  const session = await context.newCDPSession(page);
  await session.send("WebAuthn.enable");
  await session.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: verified, automaticPresenceSimulation: true },
  });
}

test("adding a passkey in Settings, signing out, and signing back in with nothing typed", async ({ page, context }) => {
  test.setTimeout(420_000);
  const me = await signInAsNewPerson(page, "keyholder");
  await fingerprintReader(context, page);

  await page.goto("/settings#settings-safety");
  await page.getByLabel("A name for it (optional)").fill("Test phone");
  await page.getByRole("button", { name: "Add a passkey" }).click();
  await expect(page.getByText("Your passkey is added")).toBeVisible();
  await expect(page.locator("[data-passkeys]").getByText("Test phone.")).toBeVisible();

  await signOut(page);
  await page.goto("/signin");
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(signedIn(page)).toBeVisible();
  await page.goto("/you");
  await expect(page.getByRole("main").getByText(`@${me.username}`).first()).toBeVisible();

  // (the sign-in is told, and listed like any other)
  await page.goto("/notifications");
  await expect(page.getByRole("main").getByText(/signed in/i).first()).toBeVisible();
  await page.goto("/settings#settings-safety");
  await expect(page.locator("[data-sign-ins] li")).not.toHaveCount(0);
  await expect(page.locator("[data-passkeys]").getByText(/last used/)).toBeVisible();

  // removed, it no longer works
  await page.getByRole("button", { name: "Remove the passkey Test phone" }).click();
  await expect(page.locator("[data-passkeys]")).toHaveCount(0);
  await signOut(page);
  await page.goto("/signin");
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/signin/);
});

test("a passkey cannot be added on a sign-in that is not recent", async ({ page, context }) => {
  test.setTimeout(300_000);
  const me = await signInAsNewPerson(page, "keeper");
  await fingerprintReader(context, page);
  const database = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await database.connect();
  await database.query(`UPDATE "Session" SET "createdAt" = now() - interval '2 hours' WHERE "userId" = (SELECT id FROM "User" WHERE username = $1)`, [me.username]);
  await database.end();
  await page.goto("/settings#settings-safety");
  await expect(page.getByText(/For your safety, a passkey can be added only/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a passkey" })).toHaveCount(0);
});

test("the sign-in page does not ask for an address, or say who is here", async ({ page, context }) => {
  test.setTimeout(180_000);
  await fingerprintReader(context, page);
  await page.goto("/signin");
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  // (this browser's store is empty: the same words as for anyone)
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("");
});
