"use server";

// What the setting-up steps save (lib/onboarding.ts). Each needs a signed-in person who has chosen a username.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { setMessagesFrom } from "@/lib/messages";
import { afterStep, finishOnboarding, followChosen } from "@/lib/onboarding";
import { setHomePlace } from "@/lib/places/home";
import { safeReturnPath } from "@/lib/session";

async function signedIn(form: FormData): Promise<{ userId: string; next: string }> {
  const session = await auth();
  const next = safeReturnPath(String(form.get("next") ?? "/"));
  if (!session?.user?.id) redirect("/signin");
  if (!session.user.username) redirect(`/welcome?next=${encodeURIComponent(next)}`);
  return { userId: session.user.id, next };
}

const list = (form: FormData, name: string) => form.getAll(name).map(String);

/** Step 2: the person's place (left as it was when the field is empty). */
export async function savePlaceAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  const name = String(form.get("place") ?? "").trim();
  if (name) await setHomePlace(userId, name);
  redirect(afterStep("place", next));
}

/** Step 4: who may start a private conversation with them. */
export async function saveSafetyAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  const choice = String(form.get("messagesFrom") ?? "");
  if (choice) await setMessagesFrom(userId, choice);
  redirect(afterStep("safety", next));
}

/** Step 5, the last: what they chose to follow. Setting up is then done. */
export async function saveFollowsAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  await followChosen(userId, { topicIds: list(form, "topic"), locationIds: list(form, "place"), userIds: list(form, "person") });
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
