"use server";

// What a parent or guardian does (lib/accounts/teens.ts). Every one of these needs the signed-in adult who supervises
// the teen: the functions they call check that, so a teen's id sent by someone else changes nothing.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ActionResult } from "@/app/actions";
import { db } from "@/lib/db";
import { requireViewer } from "@/lib/accounts/session";
import { SupervisionError, agreeAsParent, bornFrom, endSupervision, setTeenLimits } from "@/lib/accounts/teens";

const number = (form: FormData, name: string) => {
  const value = String(form.get(name) ?? "");
  return value === "" ? null : Number(value);
};

/** An adult agrees for a teen, with the code the teen gave them. (An account from before ages were asked says its own.) */
export async function agreeForTeenAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await requireViewer("/you/family");
  try {
    const me = await db.user.findUnique({ where: { id: viewer.id }, select: { birthYear: true } });
    if (me?.birthYear === null) {
      const born = bornFrom(form.get("birthMonth"), form.get("birthYear"));
      if (!born) return { error: "Please say the month and year you were born." };
      await db.user.update({ where: { id: viewer.id }, data: { birthYear: born.year, birthMonth: born.month } });
    }
    const username = await agreeAsParent(viewer.id, String(form.get("code") ?? ""));
    revalidatePath("/you/family");
    return { ok: `You now supervise @${username}.` };
  } catch (error) {
    if (error instanceof SupervisionError) return { error: error.message };
    throw error;
  }
}

export async function teenLimitsAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await requireViewer("/you/family");
  try {
    await setTeenLimits(viewer.id, String(form.get("teenId") ?? ""), { daily: number(form, "daily"), weekly: number(form, "weekly"), from: number(form, "from"), to: number(form, "to"), zone: String(form.get("zone") ?? "") || null });
  } catch (error) {
    if (error instanceof SupervisionError) return { error: error.message };
    throw error;
  }
  revalidatePath("/you/family", "layout");
  return { ok: "Saved." };
}

/** They stop supervising: the teen's account closes until an adult agrees again. */
export async function endSupervisionAction(_previous: ActionResult, form: FormData): Promise<ActionResult> {
  const viewer = await requireViewer("/you/family");
  try {
    await endSupervision(viewer.id, String(form.get("teenId") ?? ""));
  } catch (error) {
    if (error instanceof SupervisionError) return { error: error.message };
    throw error;
  }
  redirect("/you/family");
}
