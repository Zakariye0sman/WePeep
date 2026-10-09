// A person's own profile picture, and their own choices about what others see and may do (Settings).
//
// The picture is an upload of theirs like any other: decoded and written again without its hidden details before it
// is kept (lib/media/process.ts). It is public, as a profile is. Choosing another, or taking it off, deletes the old
// one from storage: nothing is kept that is not shown.
import { z } from "zod";

import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

/** A sentence the person can act on. */
export class ProfileError extends Error {}

async function forget(media: { id: string; storageKey: string } | null | undefined): Promise<void> {
  if (!media) return;
  await db.mediaAsset.delete({ where: { id: media.id } }).catch(() => undefined);
  await getStorage().delete(media.storageKey).catch(() => undefined);
}

/** Makes one of the person's own uploaded pictures their profile picture. The one before it is deleted. */
export async function setAvatar(userId: string, mediaId: string): Promise<void> {
  const [media, user] = await Promise.all([
    db.mediaAsset.findUnique({
      where: { id: mediaId },
      select: { uploaderId: true, kind: true, status: true, postId: true, avatarOf: { select: { id: true } }, _count: { select: { messages: true, evidence: true, counterEvidence: true } } },
    }),
    db.user.findUnique({ where: { id: userId }, select: { avatar: { select: { id: true, storageKey: true } } } }),
  ]);
  const unused = media && !media.postId && !media.avatarOf && media._count.messages + media._count.evidence + media._count.counterEvidence === 0;
  if (!media || media.uploaderId !== userId || media.status !== "READY" || !unused) throw new ProfileError("That picture is not available. Choose it again.");
  if (media.kind !== "IMAGE") throw new ProfileError("A profile picture is a picture.");
  await db.user.update({ where: { id: userId }, data: { avatarId: mediaId } });
  await forget(user?.avatar);
}

/** Takes the profile picture off, and deletes it. */
export async function removeAvatar(userId: string): Promise<void> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { avatar: { select: { id: true, storageKey: true } } } });
  if (!user?.avatar) return;
  await db.user.update({ where: { id: userId }, data: { avatarId: null } });
  await forget(user.avatar);
}

// ---------------------------------------------------------------- privacy

export const AUDIENCES = ["EVERYONE", "FOLLOWING", "NOBODY"] as const;
export type Audience = (typeof AUDIENCES)[number];
export const AUDIENCE_LABEL: Record<Audience, string> = { EVERYONE: "Anyone", FOLLOWING: "Only people I follow", NOBODY: "Nobody" };

const privacyInput = z.object({
  showPlace: z.boolean(),
  searchable: z.boolean(),
  repliesFrom: z.enum(AUDIENCES),
  mentionsFrom: z.enum(AUDIENCES),
  readReceipts: z.boolean(),
  showActive: z.boolean(),
});
export type Privacy = z.infer<typeof privacyInput>;

export const privacySelect = { showPlace: true, searchable: true, repliesFrom: true, mentionsFrom: true, readReceipts: true, showActive: true } as const;

/** Saves a person's privacy choices: all of them at once, as the Settings screen sends them. */
export async function setPrivacy(userId: string, raw: unknown): Promise<void> {
  const parsed = privacyInput.safeParse(raw);
  if (!parsed.success) throw new ProfileError("Those choices could not be saved. Please try again.");
  await db.user.update({ where: { id: userId }, data: parsed.data });
}
