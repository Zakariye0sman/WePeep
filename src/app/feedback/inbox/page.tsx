// The feedback people have sent, for the person who runs the site. Administrators only: to anyone else this page
// does not exist. Nothing here is public.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { handleFeedbackAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { FEEDBACK_KEPT_DAYS, FEEDBACK_KIND_LABEL, HANDLED_FEEDBACK_KEPT_DAYS, feedbackInbox, newFeedbackCount, type FeedbackKind } from "@/lib/feedback";
import { fullDate } from "@/lib/format";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "Feedback inbox" };
export const dynamic = "force-dynamic";

export default async function FeedbackInboxPage({ searchParams }: PageProps<"/feedback/inbox">) {
  const viewer = await requireViewer("/feedback/inbox");
  const query = await searchParams;
  const show = (Array.isArray(query.show) ? query.show[0] : query.show) === "done" ? "done" : "new";
  const items = await feedbackInbox(viewer, show);
  if (!items) notFound();
  const waiting = await newFeedbackCount(viewer);

  return (
    <div className="max-w-3xl">
      <h1 className="headline text-3xl">Feedback inbox</h1>
      <p className="mt-2 text-ink-soft">
        What people have told you about Prosophic. Only administrators see this. Feedback you mark as dealt with is deleted {HANDLED_FEEDBACK_KEPT_DAYS} days later; anything else, {FEEDBACK_KEPT_DAYS} days after it was sent.
      </p>
      <nav aria-label="Which feedback" className="mt-4 flex gap-2 text-sm font-semibold">
        <Link href="/feedback/inbox" className={`button button-small ${show === "new" ? "border-brand text-brand-ink" : ""}`} aria-current={show === "new" ? "page" : undefined}>New ({waiting})</Link>
        <Link href="/feedback/inbox?show=done" className={`button button-small ${show === "done" ? "border-brand text-brand-ink" : ""}`} aria-current={show === "done" ? "page" : undefined}>Dealt with</Link>
      </nav>

      {items.length === 0 ? <p className="mt-6">{show === "new" ? "No new feedback." : "Nothing has been marked as dealt with."}</p> : null}
      <ol className="mt-5 space-y-4">
        {items.map((item) => (
          <li key={item.id} className="card p-4" data-feedback={item.status}>
            <p className="kicker">{FEEDBACK_KIND_LABEL[item.kind as FeedbackKind]}</p>
            <p className="mt-2 whitespace-pre-wrap break-words font-serif text-lg">{item.message}</p>
            <p className="mt-3 text-sm text-ink-soft">
              From{" "}
              {item.user?.username ? (
                <Link href={`/u/${item.user.username}`} className="link">@{item.user.username}</Link>
              ) : item.replyTo ? (
                <>a visitor, who can be answered at <a href={`mailto:${item.replyTo}`} className="link">{item.replyTo}</a></>
              ) : (
                "a visitor who left no address"
              )}
              , {fullDate(item.createdAt)}, in the {item.fromApp ? "app" : "website"}
              {item.page ? <>, coming from <Link href={item.page} className="link">{item.page}</Link></> : null}.
            </p>
            <div className="mt-1 flex flex-wrap gap-x-3">
              <ActionForm action={handleFeedbackAction} submitLabel={item.status === "NEW" ? "Mark as dealt with" : "Put back among the new"} submitClassName="button button-small">
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="what" value={item.status === "NEW" ? "done" : "reopen"} />
              </ActionForm>
              <ActionForm action={handleFeedbackAction} submitLabel="Delete" submitClassName="button button-small">
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="what" value="delete" />
              </ActionForm>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
