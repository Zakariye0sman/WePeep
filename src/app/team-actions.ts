"use server";

// A news outlet's team, as server functions (lib/accounts/teams.ts). Each works from who is signed in, never from what a
// form says about them: the outlet's id in a form is only which outlet is meant, and lib/accounts/teams.ts checks it.
import { refresh } from "next/cache";

import type { ActionResult } from "@/app/actions";
import { requireViewer } from "@/lib/accounts/session";
import { answerTeamInvite, inviteToTeam, isEditorOf, publishSubmission, removeFromTeam, sendBackSubmission, setTeamRole, TeamError, withdrawSubmission } from "@/lib/accounts/teams";
import { deleteTip } from "@/lib/accounts/tips";
import { LimitError, take } from "@/lib/moderation/limits";

const PAGE = "/you/team";
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const roleOf = (form: FormData) => (text(form, "role") === "EDITOR" ? "EDITOR" : "REPORTER");

function said(error: unknown): ActionResult {
  if (error instanceof TeamError || error instanceof LimitError) return { error: error.message };
  throw error;
}

/** The outlet asks someone to join. Only as itself: an outlet's team is changed from the outlet's account. */
export async function inviteToTeamAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await requireViewer(PAGE);
  try {
    take("settings", viewer.id);
    await inviteToTeam(viewer.id, text(form, "username"), roleOf(form));
  } catch (error) {
    return said(error);
  }
  refresh();
  return { ok: "Asked. They join when they say yes." };
}

export async function setTeamRoleAction(form: FormData): Promise<void> {
  const viewer = await requireViewer(PAGE);
  await setTeamRole(viewer.id, text(form, "userId"), roleOf(form));
  refresh();
}

/** The outlet takes someone off, or someone leaves. */
export async function removeFromTeamAction(form: FormData): Promise<void> {
  const viewer = await requireViewer(PAGE);
  await removeFromTeam(viewer.id, text(form, "outletId") || viewer.id, text(form, "userId") || viewer.id);
  refresh();
}

export async function answerTeamInviteAction(form: FormData): Promise<void> {
  const viewer = await requireViewer(PAGE);
  await answerTeamInvite(viewer.id, text(form, "outletId"), text(form, "answer") === "yes");
  refresh();
}

export async function publishSubmissionAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await requireViewer(PAGE);
  try {
    await publishSubmission(viewer.id, text(form, "id"));
  } catch (error) {
    return said(error);
  }
  refresh();
  return { ok: "Published." };
}

export async function sendBackSubmissionAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await requireViewer(PAGE);
  try {
    await sendBackSubmission(viewer.id, text(form, "id"), text(form, "note"));
  } catch (error) {
    return said(error);
  }
  refresh();
  return { ok: "Sent back." };
}

export async function withdrawSubmissionAction(form: FormData): Promise<void> {
  const viewer = await requireViewer(PAGE);
  await withdrawSubmission(viewer.id, text(form, "id"));
  refresh();
}

/** Deletes a tip sent to the outlet: by the outlet itself, or one of its editors (lib/accounts/tips.ts). */
export async function deleteTipAction(form: FormData): Promise<void> {
  const viewer = await requireViewer(PAGE);
  const outletId = text(form, "outletId");
  if (viewer.id !== outletId && !(await isEditorOf(viewer.id, outletId))) return;
  await deleteTip(outletId, text(form, "tipId"));
  refresh();
}
