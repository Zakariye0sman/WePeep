// What became of a complaint (lib/safety/complaints.ts), at its own address: given to whoever sent it, and not to be
// guessed. It says what it is about and what a moderator decided; never the name or email address it was sent with.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { db } from "@/lib/db";
import { COMPLAINT_KINDS, COUNTER_NOTICE_WORDS } from "@/lib/safety/complaints";
import { excerpt, fullDate } from "@/lib/site/format";

export const metadata: Metadata = { title: "Your complaint", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function ComplaintStatusPage({ params }: PageProps<"/complaints/[id]">) {
  const { id } = await params;
  const complaint = await db.complaint.findUnique({
    where: { id },
    select: { kind: true, status: true, decision: true, decidedAt: true, createdAt: true, replyText: true, post: { select: { id: true, headline: true, body: true, removedAt: true } } },
  });
  if (!complaint) notFound();
  const kind = complaint.kind === "COUNTER_NOTICE" ? { words: COUNTER_NOTICE_WORDS } : COMPLAINT_KINDS.find((one) => one.kind === complaint.kind);

  return (
    <div className="mx-auto max-w-xl" data-complaint={complaint.status.toLowerCase()}>
      <h1 className="headline text-3xl">Your complaint</h1>
      <p className="mt-2 text-ink-soft">Keep this page&apos;s address: it is how you see what becomes of it. Nobody else is given it.</p>
      <div className="card mt-6 space-y-3 p-4">
        <p>
          <span className="kicker block">About</span>
          {complaint.post.removedAt ? <>{complaint.post.headline || excerpt(complaint.post.body, 120)} (no longer up)</> : <Link href={`/post/${complaint.post.id}`} className="link">{complaint.post.headline || excerpt(complaint.post.body, 120)}</Link>}
        </p>
        <p>
          <span className="kicker block">What it is</span>
          {kind?.words ?? "A complaint"}, sent {fullDate(complaint.createdAt)}
        </p>
        <p>
          <span className="kicker block">Where it is</span>
          {complaint.status === "OPEN" ? "Waiting for a moderator. A moderator may also write to you at the email address you gave." : complaint.status === "DONE" ? `Done, ${complaint.decidedAt ? fullDate(complaint.decidedAt) : ""}` : `Not upheld, ${complaint.decidedAt ? fullDate(complaint.decidedAt) : ""}`}
        </p>
        {complaint.decision ? (
          <p>
            <span className="kicker block">What the moderator decided</span>
            <span className="whitespace-pre-wrap">{complaint.decision}</span>
          </p>
        ) : null}
        {complaint.kind === "RIGHT_OF_REPLY" && complaint.status === "DONE" && complaint.replyText ? <p className="text-sm">Your reply is shown with the post, under its Context.</p> : null}
      </div>
    </div>
  );
}
