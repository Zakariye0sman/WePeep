// Appeals (lib/posts/appeals.ts; the owner, 5 November 2026: "Pets, plus official missing-person alerts"): anyone may
// post a lost or found pet; only an official account a missing person, and never anonymously; an appeal is a post of
// its own; only its author closes it, and a missing person's appeal goes out of sight once the person is found.
// Against a real (temporary) database. The people, pets and places are fictional.
import { describe, expect, it } from "vitest";

import { withTestDatabase } from "./helpers/test-db";

await withTestDatabase();
const { db } = await import("@/lib/db");
const { createPost, PostError } = await import("@/lib/posts/create");
const { AppealError, closeAppeal } = await import("@/lib/posts/appeals");
const { cardSelect } = await import("@/lib/posts/queries");

let made = 0;
const person = async (name: string, officialAs: string | null = null) =>
  (await db.user.create({ data: { email: `${name}-${(made += 1)}@example.test`, username: `${name}_${made}`, officialAs }, select: { id: true } })).id;
const appeal = (author: string, kind: "LOST_PET" | "FOUND_PET" | "MISSING_PERSON", extra: Record<string, unknown> = {}) =>
  createPost(author, { type: "LOCAL_ISSUE", headline: `${kind} on Kelso Street`, body: `Please look out on Kelso Street (${kind}).`, place: "Kelso Street", appeal: kind, ...extra });

describe("an appeal", () => {
  it("for a pet, anyone may post; for a missing person, only an official account, and never anonymously", async () => {
    const neighbour = await person("neighbour");
    const police = await person("police", "Kelso Police");
    const lost = await appeal(neighbour, "LOST_PET");
    expect((await db.post.findUniqueOrThrow({ where: { id: lost.id }, select: cardSelect })).appeal).toBe("LOST_PET");
    await expect(appeal(neighbour, "MISSING_PERSON")).rejects.toThrow("Only an official account");
    await expect(appeal(police, "MISSING_PERSON", { anonymous: true })).rejects.toThrow("cannot be anonymous");
    const missing = await appeal(police, "MISSING_PERSON", { anonymous: false });
    expect((await db.post.findUniqueOrThrow({ where: { id: missing.id }, select: { appeal: true } })).appeal).toBe("MISSING_PERSON");
    await expect(createPost(neighbour, { type: "DEBATE", body: "Seen near the park.", parentId: lost.id, appeal: "FOUND_PET" })).rejects.toThrow(PostError);
  });

  it("is closed by its author alone; a found person's appeal goes out of sight, a pet's stays, saying it is home", async () => {
    const owner = await person("owner");
    const other = await person("other");
    const police = await person("police", "Kelso Police");
    const pet = await appeal(owner, "LOST_PET");
    await expect(closeAppeal(other, pet.id)).rejects.toThrow(AppealError);
    await closeAppeal(owner, pet.id);
    expect(await db.post.findUniqueOrThrow({ where: { id: pet.id }, select: { appealClosedAt: true, removedAt: true } })).toMatchObject({ appealClosedAt: expect.any(Date), removedAt: null });
    const missing = await appeal(police, "MISSING_PERSON", { anonymous: false });
    await closeAppeal(police, missing.id);
    expect(await db.post.findUniqueOrThrow({ where: { id: missing.id }, select: { appealClosedAt: true, removedAt: true, removalReason: true } })).toMatchObject({ appealClosedAt: expect.any(Date), removedAt: expect.any(Date), removalReason: "HIDDEN" });
    const report = (await createPost(owner, { type: "LOCAL_ISSUE", headline: "Bins", body: "Bins not collected on Kelso Street.", place: "Kelso Street" })).id;
    await expect(closeAppeal(owner, report)).rejects.toThrow("That is not an appeal of yours.");
  });
});
