// Deleting an account. It removes the person and what they made, at once and for good:
//   - their posts and replies, and the discussion under them (a reply cannot stand without what it answers);
//   - their claims, and the analyses of them;
//   - evidence and counter-evidence they attached, on anyone's claims;
//   - their uploaded files, from storage as well as from the database;
//   - their likes, "helped" marks, follows, and the flags they raised;
//   - their sign-in sessions (so every device is signed out).
// Other people's claims that lose evidence this way get their badge and their post's place worked out again.
import { claimChanged } from "@/lib/claims/changed";
import { db } from "@/lib/db";
import { discardPartsOf } from "@/lib/media/parts";
import { keptForChildSafety } from "@/lib/safety/child-safety";
import { getStorage } from "@/lib/storage";

export async function deleteAccount(userId: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) return false;

  // (the teens they supervise: their accounts close until an adult agrees again, lib/accounts/teens.ts)
  await db.user.updateMany({ where: { supervision: { parentId: userId } }, data: { awaitingParent: true } });

  // Whose claims will change: other people's claims this person attached evidence to, or challenged.
  const theirs = { post: { authorId: { not: userId } } };
  const [supported, countered, files] = await Promise.all([
    db.evidence.findMany({ where: { submittedById: userId, claim: theirs }, select: { claimId: true } }),
    db.counterEvidence.findMany({ where: { submittedById: userId, claim: theirs }, select: { claimId: true } }),
    db.mediaAsset.findMany({ where: { uploaderId: userId }, select: { storageKey: true } }),
  ]);
  const affected = [...new Set([...supported, ...countered].map((row) => row.claimId))];

  // (what is known of them goes with the person below, so the files of what was still on its way go first)
  await discardPartsOf(userId).catch((error: unknown) => console.error("a deleted account's parts could not be removed from storage", error));

  // (files kept for a child-safety report stay, out of everyone's reach, until the law lets them go: lib/safety/child-safety.ts)
  const kept = await keptForChildSafety(files.map((file) => file.storageKey));

  // (the database removes everything that belongs to the person along with them: see `onDelete: Cascade` in the schema)
  await db.user.delete({ where: { id: userId } });

  for (const file of files) {
    if (kept.has(file.storageKey)) continue;
    try {
      await getStorage().delete(file.storageKey);
    } catch (error) {
      console.error("a deleted account's file could not be removed from storage", file.storageKey, error);
    }
  }

  // Evidence that pointed at one of the deleted posts now points at nothing: it is removed too, so that no claim goes
  // on counting a source that is no longer there.
  const hollow = { url: null, mediaId: null, linkedPostId: null };
  const [emptySupport, emptyCounter] = await Promise.all([
    db.evidence.findMany({ where: hollow, select: { id: true, claimId: true } }),
    db.counterEvidence.findMany({ where: hollow, select: { id: true, claimId: true } }),
  ]);
  if (emptySupport.length) await db.evidence.deleteMany({ where: { id: { in: emptySupport.map((row) => row.id) } } });
  if (emptyCounter.length) await db.counterEvidence.deleteMany({ where: { id: { in: emptyCounter.map((row) => row.id) } } });

  const changed = new Set([...affected, ...emptySupport.map((row) => row.claimId), ...emptyCounter.map((row) => row.claimId)]);
  for (const claimId of changed) await claimChanged(claimId);   // (a claim that went with a deleted thread is simply skipped)
  return true;
}
