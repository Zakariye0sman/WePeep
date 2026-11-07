// Editing your own post: its headline and its words, and what its pictures and videos show, for people who cannot see
// them (lib/posts/manage.ts, describeFiles). Every earlier wording stays readable on the post, and a claim
// other people have answered cannot be edited away (lib/posts/manage.ts). An edit that corrects a mistake can say so:
// the post then says "Corrected", with what, and the people who saw or shared it are told (lib/posts/corrections.ts).
import { serverT } from "@/lib/site/i18n-server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { editPostAction } from "@/app/actions";
import { ActionForm } from "@/components/shell/action-form";
import { db } from "@/lib/db";
import { LIMITS } from "@/lib/posts/input";
import { CORRECTION_NOTE_MAX } from "@/lib/posts/manage";
import { requireViewer } from "@/lib/accounts/session";
import { mayEditFor } from "@/lib/accounts/teams";

export const metadata: Metadata = { title: "Edit post" };
export const dynamic = "force-dynamic";

export default async function EditPostPage({ params }: PageProps<"/post/[id]/edit">) {
  const { id } = await params;
  const viewer = await requireViewer(`/post/${id}/edit`);
  const t = await serverT();
  const post = await db.post.findUnique({
    where: { id },
    select: {
      id: true,
      authorId: true,
      anonymous: true,
      parentId: true,
      rootId: true,
      type: true,
      headline: true,
      body: true,
      removedAt: true,
      claims: { orderBy: { position: "asc" }, select: { id: true, text: true, _count: { select: { challenges: true } }, evidence: { select: { submittedById: true } }, counterEvidence: { select: { submittedById: true } } } },
      media: { where: { status: "READY", kind: { in: ["IMAGE", "VIDEO"] } }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true, altText: true } },
    },
  });
  if (!post || post.removedAt || (post.authorId !== viewer.id && !(await mayEditFor(viewer.id, post)))) notFound();
  const fixed = post.claims.filter((claim) => claim._count.challenges > 0 || [...claim.evidence, ...claim.counterEvidence].some((item) => item.submittedById !== viewer.id));
  const free = post.claims.filter((claim) => !fixed.includes(claim));

  return (
    <div className="max-w-2xl">
      <h1 className="headline text-3xl">{post.parentId ? t("Edit your reply") : t("Edit your post")}</h1>
      <p className="hint mt-1">{t("Everyone can see that it was edited, and read what it said before.")}</p>

      <ActionForm action={editPostAction} submitLabel={t("Save changes")} className="mt-5 space-y-4" resetOnSuccess={false}>
        <input type="hidden" name="postId" value={post.id} />
        {post.parentId ? null : (
          <div>
            <label htmlFor="headline" className="label">Headline{post.type === "REPORT" || post.type === "LOCAL_ISSUE" ? "" : " (optional)"}</label>
            <input id="headline" name="headline" maxLength={LIMITS.headline} defaultValue={post.headline ?? ""} className="field" />
          </div>
        )}
        <div>
          <label htmlFor="body" className="label">{t("Text")}</label>
          <textarea id="body" name="body" required rows={10} maxLength={LIMITS.body} defaultValue={post.body} className="field font-display text-lg" />
        </div>
        <div className="rounded-2xl bg-surface p-3">
          <label className="flex items-start gap-3">
            <input type="checkbox" name="correction" className="mt-1 h-5 w-5 shrink-0 accent-[var(--brand)]" />
            <span>
              {t("This corrects a mistake")}
              <span className="block text-sm text-ink-soft">{post.parentId ? t("The reply will say “Corrected”, with your note, and the people who saw or shared it are told.") : t("The post will say “Corrected”, with your note, and the people who saw or shared it are told.")}</span>
            </span>
          </label>
          <label htmlFor="note" className="label mt-3">{t("What did you correct? (needed for a correction)")}</label>
          <input id="note" name="note" maxLength={CORRECTION_NOTE_MAX} className="field" placeholder={t("It was Mill Street, not Mill Lane.")} />
        </div>
        {post.media.length ? (
          <fieldset className="rounded-2xl bg-surface p-3">
            <legend className="px-1 font-semibold">{t("For people who cannot see them")}</legend>
            {post.media.map((file, at) => (
              <div key={file.id} className="mt-2 flex items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- the small picture the site makes of an upload */}
                <img src={`/media/${file.id}/small`} alt="" className="h-14 w-14 shrink-0 rounded object-cover" />
                <div className="min-w-0 flex-1">
                  <label htmlFor={`alt-${file.id}`} className="text-sm">What {file.kind === "VIDEO" ? "video" : "picture"} {post.media.length > 1 ? at + 1 : ""} shows</label>
                  <input id={`alt-${file.id}`} name={`alt-${file.id}`} maxLength={LIMITS.altText} defaultValue={file.altText ?? ""} className="field mt-1" />
                </div>
              </div>
            ))}
            <p className="hint mt-2">{t("Read aloud by screen readers. Changing it does not mark the post as edited.")}</p>
          </fieldset>
        ) : null}
        {post.claims.length ? (
          <div className="rounded-2xl bg-surface p-3 text-sm">
            <p className="font-semibold">{t("Your marked claims")}</p>
            {fixed.length ? (
              <>
                <p className="mt-1">{t("These must stay word for word, because other people have attached evidence to them or challenged them:")}</p>
                <ul className="mt-1 list-disc pl-5">
                  {fixed.map((claim) => <li key={claim.id}>“{claim.text}”</li>)}
                </ul>
              </>
            ) : null}
            {free.length ? (
              <p className="mt-2">
                {fixed.length ? t("The others stay marked as long as their sentence is still in the text, word for word. A claim whose sentence you change or remove is no longer marked, and the evidence you attached to it goes with it.") : t("They stay marked as long as their sentence is still in the text, word for word. A claim whose sentence you change or remove is no longer marked, and the evidence you attached to it goes with it.")}
              </p>
            ) : null}
          </div>
        ) : null}
      </ActionForm>
    </div>
  );
}
