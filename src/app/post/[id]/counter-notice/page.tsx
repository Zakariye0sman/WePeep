// A counter-notice (DMCA, 17 U.S.C. 512(g); lib/safety/complaints.ts, fileCounterNotice): the reporter of a post taken
// down on a copyright notice says it was taken down by mistake, with the statements the law asks for. A moderator puts it
// back up ten to fourteen working days later, unless the notice's sender says they have gone to court. Its reporter
// alone, signed in, and only for such a post.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { counterNoticeAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { getViewer } from "@/lib/accounts/session";
import { db } from "@/lib/db";
import { DETAILS_MAX } from "@/lib/safety/complaints";
import { excerpt } from "@/lib/site/format";
import { serverT } from "@/lib/site/i18n-server";

export const metadata: Metadata = { title: "Counter-notice", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CounterNoticePage({ params }: PageProps<"/post/[id]/counter-notice">) {
  const { id } = await params;
  const t = await serverT();
  const viewer = await getViewer();
  const post = await db.post.findUnique({ where: { id }, select: { id: true, headline: true, body: true, authorId: true, removalReason: true } });
  if (!viewer || !post || post.authorId !== viewer.id || post.removalReason !== "COPYRIGHT") notFound();

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl">{t("Counter-notice")}</h1>
      <p className="mt-2">{t("About your post")} <Link href={`/post/${post.id}`} className="link">{post.headline || excerpt(post.body, 120)}</Link></p>
      <p className="mt-3 text-ink-soft">
        {t("It was taken down on a copyright notice. If you believe that was a mistake (it is your own work, you had permission, or the law allows the use), say so here. It goes back up ten to fourteen working days later, unless whoever sent the notice tells us they have gone to court. Whoever sent the notice is given what you write here, your name and your address.")}
      </p>
      <ActionForm action={counterNoticeAction} submitLabel={t("Send the counter-notice")} className="mt-6 space-y-4" resetOnSuccess={false}>
        <input type="hidden" name="postId" value={post.id} />
        <div>
          <label htmlFor="counter-name" className="label">{t("Your full name")}</label>
          <input id="counter-name" name="name" required maxLength={120} autoComplete="name" className="field" />
        </div>
        <div>
          <label htmlFor="counter-address" className="label">{t("A postal address or phone number")}</label>
          <input id="counter-address" name="address" required maxLength={300} autoComplete="street-address" className="field" />
        </div>
        <div>
          <label htmlFor="counter-details" className="label">{t("Why it was taken down by mistake")}</label>
          <textarea id="counter-details" name="details" required minLength={10} maxLength={DETAILS_MAX} rows={5} className="field" />
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="goodFaith" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
          <span>{t("Under penalty of perjury, I believe in good faith it was taken down by mistake or because it was misidentified.")}</span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="accurate" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
          <span>{t("What this counter-notice says is accurate.")}</span>
        </label>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="consent" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
          <span>{t("I accept the federal court for my address (outside the United States, any court where WePeep may be found), and to be served by whoever sent the notice.")}</span>
        </label>
        <div>
          <label htmlFor="counter-signature" className="label">{t("Your signature: type your full name")}</label>
          <input id="counter-signature" name="signature" required maxLength={120} autoComplete="name" className="field" />
        </div>
      </ActionForm>
    </div>
  );
}
