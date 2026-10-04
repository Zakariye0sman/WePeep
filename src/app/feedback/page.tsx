// Feedback: anyone, signed in or not, tells the people who run Prosophic what is broken, what is missing, what they
// would change (lib/feedback.ts). It is private, and it is not how a post or a person is reported.
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { sendFeedbackAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { FeedbackMessage } from "@/components/feedback-form";
import { FEEDBACK_KIND_LABEL, FEEDBACK_KINDS, FEEDBACK_MAX, newFeedbackCount, pageOf } from "@/lib/feedback";
import { getViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Feedback", description: "Tell the people who run Prosophic what is broken, what is missing, and what you would change." };
export const dynamic = "force-dynamic";

export default async function FeedbackPage() {
  const viewer = await getViewer();
  // the page they came from, when their browser says: it often explains the feedback
  const asked = await headers();
  const host = asked.get("x-forwarded-host") ?? asked.get("host");
  const from = asked.get("referer");
  const page = host && from ? pageOf(from, `http://${host}`) ?? pageOf(from, `https://${host}`) : null;
  const waiting = await newFeedbackCount(viewer);

  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl">Feedback</h1>
      <p className="mt-2 text-ink-soft">
        Tell us what is not working, what is missing, and what you would change. It goes to the people who run Prosophic. It is not published, and it is read by a person.
      </p>
      {viewer?.role === "ADMIN" ? (
        <p className="mt-3 rounded-lg border border-rule-strong bg-raised p-3 text-sm">
          <Link href="/feedback/inbox" className="link">Read the feedback people have sent</Link>
          {waiting ? ` (${waiting} new)` : ""}.
        </p>
      ) : null}

      <ActionForm action={sendFeedbackAction} submitLabel="Send feedback" className="mt-5 space-y-5">
        <fieldset>
          <legend className="label">What is it about?</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {FEEDBACK_KINDS.map((kind, index) => (
              <label key={kind} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-rule bg-raised px-3 py-2">
                <input type="radio" name="kind" value={kind} defaultChecked={index === 0} required />
                <span>{FEEDBACK_KIND_LABEL[kind]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <FeedbackMessage max={FEEDBACK_MAX} />

        {viewer ? (
          <p className="hint">Sent as @{viewer.username}, so we know who to ask if we need to know more.</p>
        ) : (
          <div>
            <label htmlFor="feedback-reply" className="label">Your email (optional)</label>
            <input id="feedback-reply" name="replyTo" type="email" className="field" maxLength={254} autoComplete="email" />
            <p className="hint mt-1">Only if you would like an answer. It is used for that and nothing else.</p>
          </div>
        )}

        {/* (a field no person sees or fills: something that fills it is a program, and what it sends is dropped) */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label htmlFor="feedback-website">Leave this empty</label>
          <input id="feedback-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <input type="hidden" name="page" value={page ?? ""} />
      </ActionForm>

      <p className="hint mt-6">
        To report a post or a message that breaks the <Link href="/rules" className="link">rules</Link>, use Report on the post or the message itself: that goes to the moderators and onto the public record. What is kept of your feedback, and for how long, is in the <Link href="/privacy" className="link">Privacy Policy</Link>.
      </p>
    </div>
  );
}
