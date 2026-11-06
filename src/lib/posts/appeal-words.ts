// Appeals (the owner, 5 November 2026: "Pets, plus official missing-person alerts"): a post that asks people to look out
// for something. A lost or found pet, from anyone; a missing person, only from an official account (User.officialAs:
// the police, a council), since a stranger's appeal for a person can be a way to find someone who does not want to be
// found. The words, with nothing in them that needs the server, so the composer can use them too; the rules are in
// lib/posts/appeals.ts.
import type { PostAppeal } from "@/generated/prisma/client";

export type { PostAppeal };

export const APPEALS = ["LOST_PET", "FOUND_PET", "MISSING_PERSON"] as const satisfies readonly PostAppeal[];

/** What a post's mark says while the appeal is open, and once its author has closed it. */
export const APPEAL_WORDS: Record<PostAppeal, string> = { LOST_PET: "Lost pet", FOUND_PET: "Pet found", MISSING_PERSON: "Missing person" };
export const APPEAL_CLOSED_WORDS: Record<PostAppeal, string> = { LOST_PET: "Home again", FOUND_PET: "Back with its owner", MISSING_PERSON: "Found" };
/** What the author presses to close it. */
export const APPEAL_CLOSE: Record<PostAppeal, string> = { LOST_PET: "It is home", FOUND_PET: "It is back with its owner", MISSING_PERSON: "Found: take the appeal down" };
