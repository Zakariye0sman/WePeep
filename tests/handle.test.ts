// Changing one's username (lib/accounts/handle.ts; the owner, 13 November 2026: "changing your @handle (with limits)"):
// once a month, the old one kept from everyone else and leading to the new one for a month, and said in "About this
// account". Against a real (temporary) database. People are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { changeHandle, handleNow, HandleError, HANDLE_EVERY_DAYS, HANDLE_HELD_DAYS } = await import("@/lib/accounts/handle");
const { aboutLines } = await import("@/lib/accounts/about");

const DAY = 86_400_000;

describe("a username", () => {
  it("changes once a month at most; the old one is held for its owner and leads to the new one, then is free", async () => {
    const mara = await db.user.create({ data: { email: "mara_handle@example.test", username: "mara_reports" }, select: { id: true } });
    const other = await db.user.create({ data: { email: "other_handle@example.test", username: "other_person" }, select: { id: true } });
    const at = new Date("2026-11-13T10:00:00Z");
    await expect(changeHandle(mara.id, "Not Allowed!", at)).rejects.toBeInstanceOf(HandleError);
    await expect(changeHandle(mara.id, "other_person", at)).rejects.toThrow(/taken/);
    expect(await changeHandle(mara.id, "mara_news", at)).toBe("mara_news");
    // (not again within the month)
    await expect(changeHandle(mara.id, "mara_again", new Date(at.getTime() + DAY))).rejects.toThrow(/once every/);
    // (the old one: nobody else may take it, and its links lead to the new one)
    await expect(changeHandle(other.id, "mara_reports", new Date(at.getTime() + 2 * DAY))).rejects.toThrow(/taken/);
    expect(await handleNow("mara_reports", new Date(at.getTime() + 2 * DAY))).toBe("mara_news");
    // (after the month, free for anyone, and leading nowhere)
    const later = new Date(at.getTime() + (HANDLE_HELD_DAYS + 1) * DAY);
    expect(await handleNow("mara_reports", later)).toBeNull();
    expect(await changeHandle(other.id, "mara_reports", later)).toBe("mara_reports");
    // ("About this account" says so)
    const shown = await db.user.findUniqueOrThrow({ where: { id: mara.id }, select: { createdAt: true, verifiedAs: true, verifiedAt: true, officialAs: true, website: true, domainVerified: true, reporterType: true, nameChanges: true, nameChangedAt: true, handleChanges: true, handleChangedAt: true } });
    expect(aboutLines(shown).some((line) => line.startsWith("Its username changed once, last on"))).toBe(true);
    expect(HANDLE_EVERY_DAYS).toBe(30);
  });
});
