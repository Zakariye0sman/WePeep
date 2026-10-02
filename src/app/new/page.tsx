// Writing a post, or a reply (?replyTo=<post>), or a challenge to one claim (&challenge=<claim>).
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Composer } from "@/components/composer/composer";
import { db } from "@/lib/db";
import { excerpt } from "@/lib/format";
import { POST_TYPES, type PostType } from "@/lib/posts/input";
import { requireViewer } from "@/lib/session";

export const metadata: Metadata = { title: "New post" };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function isWebAddress(value: string): boolean {
  if (!value || value.length > 2000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export default async function NewPostPage({ searchParams }: PageProps<"/new">) {
  const query = await searchParams;
  const replyToId = one(query.replyTo);
  const challengeId = one(query.challenge);
  const askedType = one(query.type);
  const story = !replyToId && one(query.link) ? `&link=${encodeURIComponent(one(query.link)!)}&title=${encodeURIComponent(one(query.title) ?? "")}` : "";
  const back = `/new${replyToId ? `?replyTo=${encodeURIComponent(replyToId)}${challengeId ? `&challenge=${encodeURIComponent(challengeId)}` : ""}` : `?type=${encodeURIComponent(askedType ?? "REPORT")}${story}`}`;
  const viewer = await requireViewer(back);

  let replyTo: { id: string; summary: string } | null = null;
  let challenge: { claimId: string; text: string } | null = null;
  if (replyToId) {
    const parent = await db.post.findUnique({ where: { id: replyToId }, select: { id: true, rootId: true, headline: true, body: true, removedAt: true } });
    if (!parent || parent.removedAt) notFound();
    replyTo = { id: parent.id, summary: parent.headline || excerpt(parent.body, 120) };
    if (challengeId) {
      const claim = await db.claim.findUnique({ where: { id: challengeId }, select: { id: true, text: true, postId: true } });
      // (a claim of the post being answered, or of the post that started its thread)
      if (!claim || (claim.postId !== parent.id && claim.postId !== parent.rootId)) notFound();
      challenge = { claimId: claim.id, text: claim.text };
    }
  }

  // "Discuss this story" on the News page: the article's address and headline, taken as plain text and nothing more.
  const link = one(query.link) ?? "";
  const about = !replyToId && isWebAddress(link) ? { url: link, title: (one(query.title) ?? "").trim().slice(0, 200) || link } : null;

  const [places, topics, me] = await Promise.all([
    db.location.findMany({ orderBy: { name: "asc" }, take: 200, select: { name: true } }),
    db.topic.findMany({ orderBy: { name: "asc" }, take: 200, select: { name: true } }),
    db.user.findUnique({ where: { id: viewer.id }, select: { homeLocation: { select: { name: true } } } }),
  ]);

  return (
    <div>
      <h1 className="headline text-3xl">{challenge ? "Challenge a claim" : replyTo ? "Reply" : "New post"}</h1>
      <Composer
        initialType={POST_TYPES.includes(askedType as PostType) ? (askedType as PostType) : "REPORT"}
        replyTo={replyTo}
        challenge={challenge}
        places={places.map((place) => place.name)}
        topics={topics.map((topic) => topic.name)}
        homePlace={me?.homeLocation?.name ?? null}
        about={about}
      />
    </div>
  );
}
