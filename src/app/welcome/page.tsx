// Right after the first sign-in, step 1 of the setting-up steps (lib/accounts/onboarding.ts): choose the public handle,
// say when they were born, and agree to the Terms. A pseudonym is fine; the email is never shown. The steps after this
// one can be skipped.
//
// The month and year are asked plainly, with nothing to say what age matters, so that nobody is led to give another
// (lib/accounts/teens.ts). Under 13 the account goes at once with nothing kept, and a cookie stops the form being tried
// again with another year for a day. 13 to 16, a parent has to agree before anything else.
import type { Metadata } from "next";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { StepHeader } from "@/components/accounts/onboarding";
import { db } from "@/lib/db";
import { stepHref } from "@/lib/accounts/onboarding";
import { safeReturnPath } from "@/lib/accounts/session";
import { bornFrom, joiningAs, joiningData } from "@/lib/accounts/teens";
import { TERMS_VERSION, TOO_YOUNG_COOKIE } from "@/lib/site";
import { displayNameSchema, usernameSchema } from "@/lib/accounts/usernames";

export const metadata: Metadata = { title: "Choose a username" };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default async function WelcomePage({ searchParams }: PageProps<"/welcome">) {
  const query = await searchParams;
  const next = safeReturnPath(query.next);
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");
  if (session.user.awaitingParent) redirect(`/welcome/parent?next=${encodeURIComponent(next)}`);
  if (session.user.username) {
    // (someone who has not finished setting up picks it up again; everyone else goes where they were going)
    const me = await db.user.findUnique({ where: { id: session.user.id }, select: { onboardedAt: true } });
    redirect(me?.onboardedAt ? next : stepHref("place", next));
  }
  if ((await cookies()).get(TOO_YOUNG_COOKIE)) redirect("/too-young");
  const error = Array.isArray(query.error) ? query.error[0] : query.error;

  async function choose(formData: FormData) {
    "use server";
    const current = await auth();
    if (!current?.user?.id) redirect("/signin");
    const back = safeReturnPath(String(formData.get("next") ?? "/"));
    const fail = (message: string) => redirect(`/welcome?next=${encodeURIComponent(back)}&error=${encodeURIComponent(message)}`);
    if (formData.get("agree") !== "yes") return fail("Please read and agree to the Terms of Service and the Privacy Policy to continue.");
    const username = usernameSchema.safeParse(formData.get("username"));
    if (!username.success) return fail(username.error.issues[0]?.message ?? "Choose a different username.");
    const displayName = displayNameSchema.safeParse(String(formData.get("displayName") ?? ""));
    if (!displayName.success) return fail(displayName.error.issues[0]?.message ?? "That name is too long.");
    const born = bornFrom(formData.get("birthMonth"), formData.get("birthYear"));
    if (!born) return fail("Please say the month and year you were born.");
    if (joiningAs(born) === "too-young") {
      (await cookies()).set(TOO_YOUNG_COOKIE, "1", { maxAge: 86_400, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
      await db.user.delete({ where: { id: current.user.id } });
      redirect("/too-young");
    }
    if (await db.user.findUnique({ where: { username: username.data }, select: { id: true } })) return fail("That username is taken.");
    const joining = joiningData(born);
    try {
      await db.user.update({
        where: { id: current.user.id },
        // (which Terms and Privacy Policy the person agreed to, and when)
        data: { username: username.data, displayName: displayName.data || null, termsVersion: TERMS_VERSION, termsAcceptedAt: new Date(), ...joining },
      });
    } catch {
      return fail("That username is taken.");   // (someone took it between the check and the save)
    }
    revalidatePath("/", "layout");   // the bar at the top now shows the person as signed in
    redirect("teen" in joining ? `/welcome/parent?next=${encodeURIComponent(back)}` : stepHref("place", back));
  }

  return (
    <section className="rise-in max-w-md" aria-labelledby="welcome-title">
      <StepHeader step="name" />
      <h1 id="welcome-title" className="headline text-3xl">Choose a username</h1>
      <p className="mt-2 text-ink-soft">
        This is the name people see on what you post. It does not have to be your real name: reporting under a pseudonym is allowed here.
      </p>
      {error ? <p role="alert" className="error mt-4">{error}</p> : null}
      <form action={choose} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="username" className="label">Username</label>
          <input id="username" name="username" required minLength={3} maxLength={30} pattern="[a-z0-9_]{3,30}" autoComplete="off" autoCapitalize="none" spellCheck={false} className="field" aria-describedby="username-hint" />
          <p id="username-hint" className="hint mt-1">3 to 30 lowercase letters, digits or underscores.</p>
        </div>
        <div>
          <label htmlFor="displayName" className="label">Display name <span className="font-normal text-ink-soft">(optional)</span></label>
          <input id="displayName" name="displayName" maxLength={60} autoComplete="off" className="field" />
        </div>
        <fieldset>
          <legend className="label">When were you born?</legend>
          <div className="flex gap-2">
            <select name="birthMonth" required defaultValue="" aria-label="Month" className="field">
              <option value="" disabled>Month</option>
              {MONTHS.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
            </select>
            <input name="birthYear" required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="Year" aria-label="Year" autoComplete="off" className="field w-28 shrink-0" />
          </div>
          <p className="hint mt-1">Never shown to anyone.</p>
        </fieldset>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="agree" value="yes" required className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
          <span>
            I agree to the <Link href="/terms" target="_blank" rel="noopener" className="link">Terms of Service</Link> and the <Link href="/privacy" target="_blank" rel="noopener" className="link">Privacy Policy</Link>.
          </span>
        </label>
        <button type="submit" className="button button-primary w-full">Continue</button>
      </form>
    </section>
  );
}
