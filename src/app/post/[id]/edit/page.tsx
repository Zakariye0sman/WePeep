// Editing your own post: its headline and its words. Every earlier wording stays readable on the post, and a claim
// other people have answered cannot be edited away (lib/posts/manage.ts). An edit that corrects a mistake can say so:
// the post then says "Corrected", with what, and the people who saw or shared it are told (lib/posts/corrections.ts).
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { editPostAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { LIMITS } from "@/lib/posts/input";
import { CORRECTION_NOTE_MAX } from "@/lib/posts/manage";
import { requireViewer } from "@/lib/accounts/session";

export const metadata: Metadata = { title: "Edit post" };
export const dynamic = "force-dynamic";

export default async function EditPostPage({ params }: PageProps<"/post/[id]/edit">) {
  const { id } = await params;
  const viewer = await requireViewer(`/post/${id}/edit`);
  const post = await db.post.findUnique({
    where: { id },
    select: {
      id: true,
      authorId: true,
      parentId: true,
      rootId: true,
      type: true,
      headline: true,
      body: true,
      removedAt: true,
      claims: { orderBy: { position: "asc" }, select: { id: true, text: true, _count: { select: { challenges: true } }, evidence: { select: { submittedById: true } }, counterEvidence: { select: { submittedById: true } } } },
    },
  });
  if (!post || post.removedAt || post.authorId !== viewer.id) notFound();
  const fixed = post.claims.filter((claim) => claim._count.challenges > 0 || [...claim.evidence, ...claim.counterEvidence].some((item) => item.submittedById !== viewer.id));
  const free = post.claims.filter((claim) => !fixed.includes(claim));

  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl">Edit your {post.parentId ? "reply" : "post"}</h1>
      <p className="hint mt-1">Everyone can see that it was edited, and read what it said before.</p>

      <ActionForm action={editPostAction} submitLabel="Save changes" className="mt-5 space-y-4" resetOnSuccess={false}>
        <input type="hidden" name="postId" value={post.id} />
        {post.parentId ? null : (
          <div>
            <label htmlFor="headline" className="label">Headline{post.type === "REPORT" || post.type === "LOCAL_ISSUE" ? "" : " (optional)"}</label>
            <input id="headline" name="headline" maxLength={LIMITS.headline} defaultValue={post.headline ?? ""} className="field" />
          </div>
        )}
        <div>
          <label htmlFor="body" className="label">Text</label>
          <textarea id="body" name="body" required rows={10} maxLength={LIMITS.body} defaultValue={post.body} className="field font-serif text-lg" />
        </div>
        <div className="rounded-lg border border-rule p-3">
          <label className="flex items-start gap-3">
            <input type="checkbox" name="correction" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
            <span>
              This corrects a mistake
              <span className="block text-sm text-ink-soft">The {post.parentId ? "reply" : "post"} will say “Corrected”, with your note, and the people who saw or shared it are told.</span>
            </span>
          </label>
          <label htmlFor="note" className="label mt-3">What did you correct? (needed for a correction)</label>
          <input id="note" name="note" maxLength={CORRECTION_NOTE_MAX} className="field" placeholder="It was Mill Street, not Mill Lane." />
        </div>
        {post.claims.length ? (
          <div className="rounded-lg border border-rule p-3 text-sm">
            <p className="font-semibold">Your marked claims</p>
            {fixed.length ? (
              <>
                <p className="mt-1">These must stay word for word, because other people have attached evidence to them or challenged them:</p>
                <ul className="mt-1 list-disc pl-5">
                  {fixed.map((claim) => <li key={claim.id}>“{claim.text}”</li>)}
                </ul>
              </>
            ) : null}
            {free.length ? (
              <p className="mt-2">
                {fixed.length ? "The others stay" : "They stay"} marked as long as their sentence is still in the text, word for word. A claim whose sentence you change or remove is no longer marked, and the evidence you attached to it goes with it.
              </p>
            ) : null}
          </div>
        ) : null}
      </ActionForm>
    </div>
  );
}
