"use server";

// What the setting-up steps save (lib/accounts/onboarding.ts). Each needs a signed-in person who has chosen a username.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { setGenres } from "@/lib/accounts/interests";
import { setMessagesFrom } from "@/lib/messages";
import { afterStep, finishOnboarding, followChosen } from "@/lib/accounts/onboarding";
import { setHomePlace } from "@/lib/places/home";
import { safeReturnPath } from "@/lib/accounts/session";
import { keptOn } from "@/lib/accounts/teens";

async function signedIn(form: FormData): Promise<{ userId: string; next: string }> {
  const session = await auth();
  const next = safeReturnPath(String(form.get("next") ?? "/"));
  if (!session?.user?.id) redirect("/signin");
  if (!session.user.username) redirect(`/welcome?next=${encodeURIComponent(next)}`);
  if (session.user.awaitingParent) redirect(`/welcome/parent?next=${encodeURIComponent(next)}`);
  return { userId: session.user.id, next };
}

const list = (form: FormData, name: string) => form.getAll(name).map(String);

/** Step 2: a line about themselves, and who may start a private conversation with them. (Their picture is saved as it is chosen.) */
export async function saveProfileAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  await db.user.update({ where: { id: userId }, data: { bio: String(form.get("bio") ?? "").trim().slice(0, 500) || null } });
  const choice = String(form.get("messagesFrom") ?? "");
  if (choice) await setMessagesFrom(userId, choice);
  redirect(afterStep("profile", next));
}

/** Staying safe: whether upsetting pictures are covered, and whether their place shows on their profile. */
export async function saveSafetyAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  await db.user.update({ where: { id: userId }, data: await keptOn(userId, { coverSensitive: form.has("coverSensitive"), showPlace: form.has("showPlace") }) });
  redirect(afterStep("safety", next));
}

/** How labels work: read, and on. */
export async function readLabelsAction(form: FormData): Promise<void> {
  const { next } = await signedIn(form);
  redirect(afterStep("labels", next));
}

/** Step 3: the genres of short video they want to watch (lib/clips/genres.ts). */
export async function saveTopicsAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  await setGenres(userId, list(form, "genre"));
  redirect(afterStep("topics", next));
}

/** Step 4: the person's place (left as it was when the field is empty). */
export async function savePlaceAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  const name = String(form.get("place") ?? "").trim();
  if (name) await setHomePlace(userId, name);
  redirect(afterStep("place", next));
}

/** Step 5, the last: what they chose to follow. Setting up is then done. */
export async function saveFollowsAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  await followChosen(userId, { locationIds: list(form, "place"), userIds: list(form, "person") });
  await finishOnboarding(userId);
  revalidatePath("/", "layout");
  redirect(afterStep("follow", next));
}

/** From any step after the first: stop here, and do not be asked again. */
export async function skipRestAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  await finishOnboarding(userId);
  revalidatePath("/", "layout");
  redirect(next);
}
