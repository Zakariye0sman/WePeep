// Team accounts (the owner's spec, 29 October 2026: "Team accounts for news outlets, with editor roles"). A news outlet's
// account keeps its own sign-in, which nobody on its team is given: each works from their own account, so removing
// someone ends what they can do at once, and the log says who did what. Readers see only the outlet.
//
// An editor publishes as the outlet and edits its posts, with the usual public history of changes. A reporter writes for
// the outlet, and what they write waits at the desk for an editor. Only the outlet's own account changes the team, takes
// a post down or deletes one. Nobody joins without saying yes (as co-authors do, lib/posts/collaborators.ts).
//
// Team powers stop at anonymous posts. A post for an outlet is never anonymous, and no member can open, edit or list one
// the outlet made itself: that would tell its team which anonymous posts are the outlet's, and they may not be its to know.
import type { TeamRole } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { notify } from "@/lib/notifications";
import { createPost, PostError } from "@/lib/posts/create";

export const TEAM_MAX = 50;
export const TEAM_NOTE_MAX = 500;

export class TeamError extends Error {}

/** Their role at an outlet, once they have said yes. */
export async function roleAt(userId: string, outletId: string): Promise<TeamRole | null> {
  const member = await db.teamMember.findUnique({ where: { outletId_userId: { outletId, userId } }, select: { role: true, acceptedAt: true } });
  return member?.acceptedAt ? member.role : null;
}

/** Whether someone may publish as this outlet and edit its posts. */
export async function isEditorOf(userId: string, outletId: string): Promise<boolean> {
  return (await roleAt(userId, outletId)) === "EDITOR";
}

/** Notes what a member did as the outlet. */
export async function logTeam(outletId: string, userId: string, action: "PUBLISHED" | "EDITED", postId: string): Promise<void> {
  await db.teamLog.create({ data: { outletId, userId, action, postId } });
}

async function outletOf(outletId: string) {
  const outlet = await db.user.findUnique({ where: { id: outletId }, select: { reporterType: true } });
  if (outlet?.reporterType !== "OUTLET") throw new TeamError("Only a news outlet's account can have a team: say so in Settings, Profile.");
}

/** The outlet asks someone, by username, to join. They are told, and it waits for them. */
export async function inviteToTeam(outletId: string, username: string, role: TeamRole): Promise<void> {
  await outletOf(outletId);
  const name = username.trim().replace(/^@/, "").toLowerCase();
  if (!name) throw new TeamError("Write their username.");
  const person = await db.user.findFirst({ where: { username: name }, select: { id: true } });
  if (!person) throw new TeamError(`There is nobody on Prosophic called @${name}.`);
  if (person.id === outletId) throw new TeamError("This is the outlet's own account.");
  if (await db.block.count({ where: { OR: [{ blockerId: outletId, blockedId: person.id }, { blockerId: person.id, blockedId: outletId }] } })) throw new TeamError(`@${name} cannot be asked.`);
  if (await db.teamMember.count({ where: { outletId, userId: person.id } })) throw new TeamError(`@${name} is on your team already, or has been asked.`);
  if ((await db.teamMember.count({ where: { outletId } })) >= TEAM_MAX) throw new TeamError(`A team can have ${TEAM_MAX} people.`);
  await db.teamMember.create({ data: { outletId, userId: person.id, role } });
  await notify({ userId: person.id, kind: "TEAM_INVITE", actorId: outletId });
}

/** Says yes (the outlet is told), or no (the invitation goes; it is not told). */
export async function answerTeamInvite(userId: string, outletId: string, accept: boolean): Promise<void> {
  const asked = await db.teamMember.findUnique({ where: { outletId_userId: { outletId, userId } }, select: { acceptedAt: true } });
  if (!asked) throw new TeamError("That invitation is no longer there.");
  if (!accept) {
    await db.teamMember.delete({ where: { outletId_userId: { outletId, userId } } });
    return;
  }
  if (asked.acceptedAt) return;
  await db.teamMember.update({ where: { outletId_userId: { outletId, userId } }, data: { acceptedAt: new Date() } });
  await notify({ userId: outletId, kind: "TEAM_JOINED", actorId: userId });
}

/** The outlet changes someone's role. */
export async function setTeamRole(outletId: string, userId: string, role: TeamRole): Promise<void> {
  await db.teamMember.updateMany({ where: { outletId, userId }, data: { role } });
}

/** The outlet takes someone off the team, or they leave. It ends at once. */
export async function removeFromTeam(byId: string, outletId: string, userId: string): Promise<void> {
  if (byId !== outletId && byId !== userId) throw new TeamError("Only the outlet, or the person themselves, can do that.");
  await db.teamMember.deleteMany({ where: { outletId, userId } });
}

/** Whether a post may be handled by someone for the outlet that wrote it: an editor's, and never an anonymous one. */
export async function mayEditFor(userId: string, post: { authorId: string; anonymous: boolean }): Promise<boolean> {
  return !post.anonymous && (await isEditorOf(userId, post.authorId));
}

/**
 * A new report from a member, for the outlet (POST /api/posts, `team` in what the editor sends). An editor's goes up at
 * once, in the outlet's name; a reporter's waits at the desk. Both are checked when they are made, not when offered.
 */
export async function postForOutlet(userId: string, outletId: string, raw: unknown, clientId?: string): Promise<{ id: string; url: string }> {
  const role = await roleAt(userId, outletId);
  if (!role) throw new TeamError("You are not on that outlet's team.");
  const sent = (raw ?? {}) as { anonymous?: unknown; parentId?: unknown; mediaIds?: unknown };
  if (sent.anonymous === true) throw new TeamError("A post for an outlet is never anonymous. Post it from your own account.");
  if (sent.parentId) throw new TeamError("Only a new report can be written for an outlet.");
  if (role === "EDITOR") {
    const made = await createPost(outletId, { ...(raw as object), anonymous: false }, { clientId, team: { uploadedBy: userId } });
    await logTeam(outletId, userId, "PUBLISHED", made.id);
    return { id: made.id, url: `/post/${made.id}` };
  }
  const mediaIds = Array.isArray(sent.mediaIds) ? sent.mediaIds.filter((id): id is string => typeof id === "string") : [];
  if (mediaIds.length && (await db.mediaAsset.count({ where: { id: { in: mediaIds }, uploaderId: userId, status: "READY", postId: null } })) !== new Set(mediaIds).size) {
    throw new TeamError("An attached file is not available. Upload it again.");
  }
  const outlet = await db.user.findUniqueOrThrow({ where: { id: outletId }, select: { username: true } });
  const waiting = await db.teamSubmission.create({ data: { outletId, reporterId: userId, payload: { ...(raw as object), anonymous: false }, mediaIds }, select: { id: true } });
  const editors = await db.teamMember.findMany({ where: { outletId, role: "EDITOR", acceptedAt: { not: null } }, select: { userId: true }, take: 20 });
  for (const person of [{ userId: outletId }, ...editors]) await notify({ userId: person.userId, kind: "TEAM_SUBMITTED", actorId: userId, detail: outlet.username });
  return { id: waiting.id, url: `/you/team/${outlet.username}` };
}

async function waitingAtDesk(editorId: string, submissionId: string) {
  const waiting = await db.teamSubmission.findUnique({ where: { id: submissionId }, select: { id: true, outletId: true, reporterId: true, payload: true, status: true } });
  if (!waiting || waiting.status !== "WAITING") throw new TeamError("That is no longer at the desk.");
  if (editorId !== waiting.outletId && !(await isEditorOf(editorId, waiting.outletId))) throw new TeamError("Only an editor can do that.");
  return waiting;
}

/** An editor publishes what a reporter sent, in the outlet's name. Pressed twice, it goes up once. */
export async function publishSubmission(editorId: string, submissionId: string): Promise<string> {
  const waiting = await waitingAtDesk(editorId, submissionId);
  let made: { id: string };
  try {
    made = await createPost(waiting.outletId, waiting.payload, { clientId: waiting.id, team: { uploadedBy: waiting.reporterId } });
  } catch (error) {
    if (error instanceof PostError) throw new TeamError(error.message);
    throw error;
  }
  await db.teamSubmission.update({ where: { id: waiting.id }, data: { status: "PUBLISHED", postId: made.id, decidedById: editorId, decidedAt: new Date() } });
  await logTeam(waiting.outletId, editorId, "PUBLISHED", made.id);
  await notify({ userId: waiting.reporterId, kind: "TEAM_DECIDED", actorId: waiting.outletId, postId: made.id });
  return made.id;
}

/** An editor sends it back, saying what it needs. */
export async function sendBackSubmission(editorId: string, submissionId: string, note: string): Promise<void> {
  const waiting = await waitingAtDesk(editorId, submissionId);
  const words = note.trim().slice(0, TEAM_NOTE_MAX);
  if (!words) throw new TeamError("Say what it needs.");
  await db.teamSubmission.update({ where: { id: waiting.id }, data: { status: "SENT_BACK", note: words, decidedById: editorId, decidedAt: new Date() } });
  await notify({ userId: waiting.reporterId, kind: "TEAM_DECIDED", actorId: waiting.outletId, detail: words });
}

/** A reporter takes back what is still waiting. */
export async function withdrawSubmission(reporterId: string, submissionId: string): Promise<void> {
  await db.teamSubmission.deleteMany({ where: { id: submissionId, reporterId, status: "WAITING" } });
}

/** The outlets someone is on, and those asking them. An outlet's own account is told so. */
export async function teamsOf(userId: string) {
  const [rows, me] = await Promise.all([
    db.teamMember.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { role: true, acceptedAt: true, outlet: { select: { id: true, username: true, displayName: true } } } }),
    db.user.findUnique({ where: { id: userId }, select: { reporterType: true } }),
  ]);
  return { asking: rows.filter((row) => !row.acceptedAt), joined: rows.filter((row) => row.acceptedAt), outlet: me?.reporterType === "OUTLET" };
}

/** The outlets someone can write for, for the editor. */
export async function outletsToWriteFor(userId: string) {
  const { joined } = await teamsOf(userId);
  return joined.filter((row) => row.outlet.username).map((row) => ({ id: row.outlet.id, name: row.outlet.username!, role: row.role }));
}

const personSelect = { id: true, username: true, displayName: true } as const;

/** The team as the outlet's page shows it. What each may see of it is the page's to say: `canRun` is the outlet itself. */
export async function teamPage(outletId: string, viewerId: string) {
  const canRun = viewerId === outletId;
  const role = canRun ? null : await roleAt(viewerId, outletId);
  if (!canRun && !role) return null;
  const editing = canRun || role === "EDITOR";
  const [members, desk, mine, log, recent] = await Promise.all([
    db.teamMember.findMany({ where: { outletId }, orderBy: { createdAt: "asc" }, select: { role: true, acceptedAt: true, user: { select: personSelect } } }),
    editing ? db.teamSubmission.findMany({ where: { outletId, status: "WAITING" }, orderBy: { createdAt: "asc" }, take: 50, select: { id: true, payload: true, mediaIds: true, createdAt: true, reporter: { select: personSelect } } }) : [],
    db.teamSubmission.findMany({ where: { outletId, reporterId: viewerId }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, payload: true, status: true, note: true, postId: true, createdAt: true } }),
    editing ? db.teamLog.findMany({ where: { outletId }, orderBy: { createdAt: "desc" }, take: 40, select: { id: true, action: true, createdAt: true, user: { select: personSelect }, post: { select: { id: true, headline: true, body: true } } } }) : [],
    // (never its anonymous posts: see above)
    editing ? db.post.findMany({ where: { authorId: outletId, anonymous: false, parentId: null, removedAt: null }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, headline: true, body: true, createdAt: true } }) : [],
  ]);
  return { canRun, role, editing, members, desk, mine, log, recent };
}
