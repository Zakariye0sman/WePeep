// A complaint about a post from someone it concerns (lib/safety/complaints.ts): apart from reporting a rule broken,
// and open to anyone, with an account or not. They say who they are, how to answer them (an email address, which only
// WePeop's moderators see), and what is wrong; for a right of reply, the reply they want shown with the post. What
// becomes of it is at the complaint's own address, given to them when they send it.
import { serverT } from "@/lib/site/i18n-server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { complaintAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { COMPLAINT_KINDS, DETAILS_MAX, REPLY_MAX } from "@/lib/safety/complaints";
import { excerpt } from "@/lib/site/format";

export const metadata: Metadata = { title: "Is it about you?", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ComplaintPage({ params }: PageProps<"/post/[id]/complaint">) {
  const { id } = await params;
  const t = await serverT();
  const post = await db.post.findUnique({ where: { id }, select: { id: true, headline: true, body: true, removedAt: true, parentId: true } });
  if (!post || post.removedAt || post.parentId) notFound();

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="headline text-3xl">{t("Is this post about you?")}</h1>
      <p className="mt-2">
        {t("About")} <Link href={`/post/${post.id}`} className="link">{post.headline || excerpt(post.body, 120)}</Link>
      </p>
      <p className="mt-3 text-ink-soft">
        {t("If you are shown in it, it shares private things about you, it says something false about you, or you want your side shown with it, tell WePeop's moderators here. This is apart from reporting a rule broken, and you do not need an account.")}
      </p>
      <ActionForm action={complaintAction} submitLabel={t("Send it to the moderators")} className="mt-5 space-y-4" resetOnSuccess={false}>
        <input type="hidden" name="postId" value={post.id} />
        <fieldset>
          <legend className="label">{t("What is it about?")}</legend>
          {COMPLAINT_KINDS.map((one, at) => (
            <label key={one.kind} className="flex items-start gap-3 py-1.5">
              <input type="radio" name="kind" value={one.kind} defaultChecked={at === 0} className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
              <span>
                {t(one.words)}
                <span className="block text-sm text-ink-soft">{t(one.hint)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div>
          <label htmlFor="complaint-name" className="label">{t("Your name, or your organisation's")}</label>
          <input id="complaint-name" name="name" required maxLength={120} autoComplete="name" className="field" />
        </div>
        <div>
          <label htmlFor="complaint-contact" className="label">{t("An email address to answer you at")}</label>
          <input id="complaint-contact" name="contact" type="email" required maxLength={200} autoComplete="email" className="field" />
          <p className="hint mt-1">{t("Only WePeop's moderators see it, to answer you. It is never shown with the post, nor to its reporter.")}</p>
        </div>
        <div>
          <label htmlFor="complaint-details" className="label">{t("What is wrong?")}</label>
          <textarea id="complaint-details" name="details" required minLength={10} maxLength={DETAILS_MAX} rows={5} className="field" />
          <p className="hint mt-1">{t("Where in the post (a picture, a sentence), and what you would like done: blurred, taken down, corrected.")}</p>
        </div>
        <div>
          <label htmlFor="complaint-reply" className="label">{t("Your reply (only if you want to reply to it)")}</label>
          <textarea id="complaint-reply" name="replyText" maxLength={REPLY_MAX} rows={4} className="field" />
          <p className="hint mt-1">{t("If a moderator accepts it, it is shown with the post, under its Context, with your name.")}</p>
        </div>
        <p className="hint">
          {t("A moderator decides each complaint and says what was done. A post is taken down only under the")} <Link href="/help#rules" className="link">{t("four rules")}</Link>{t("; showing where someone lives or how to reach them is one of them.")} <Link href="/privacy" className="link">{t("Privacy Policy")}</Link>
        </p>
      </ActionForm>
    </div>
  );
}
