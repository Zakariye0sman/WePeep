"use server";

// What the setting-up steps save (lib/accounts/onboarding.ts). Each needs a signed-in person who has chosen a username.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { setGenres } from "@/lib/accounts/interests";
import { afterStep, finishOnboarding } from "@/lib/accounts/onboarding";
import { setHomePlace } from "@/lib/places/home";
import { safeReturnPath } from "@/lib/accounts/session";

async function signedIn(form: FormData): Promise<{ userId: string; next: string }> {
  const session = await auth();
  const next = safeReturnPath(String(form.get("next") ?? "/"));
  if (!session?.user?.id) redirect("/signin");
  if (!session.user.username) redirect(`/welcome?next=${encodeURIComponent(next)}`);
  if (session.user.awaitingParent) redirect(`/welcome/parent?next=${encodeURIComponent(next)}`);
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

/** Step 3, the last: the genres of short video they want to watch (lib/clips/genres.ts). Setting up is then done. */
export async function saveTopicsAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  await setGenres(userId, list(form, "genre"));
  await finishOnboarding(userId);
  revalidatePath("/", "layout");
  redirect(afterStep("topics", next));
}

/** From any step after the first: stop here, and do not be asked again. */
export async function skipRestAction(form: FormData): Promise<void> {
  const { userId, next } = await signedIn(form);
  await finishOnboarding(userId);
  revalidatePath("/", "layout");
  redirect(next);
}
