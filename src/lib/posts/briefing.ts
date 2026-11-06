// The daily briefing (the owner's spec, 29 October 2026: "Daily briefing: a short morning or evening digest of local
// and followed stories"). `/briefing`: the reports of the last day from the person's own place and the people, places
// and communities they follow, verified ones first, then the best evidenced, at most BRIEFING_POSTS, and what is
// still developing. With nothing of their own to go on, the day's verified reports. Asked for in Settings, a
// notification says it is ready at the hour they chose, once a day, in their own time (sendBriefings, hourly).
//
// By email too, for someone who asks for that (the owner, 6 November 2026, as Nextdoor, Substack and Medium send theirs:
// User.briefingEmail): the same posts, as plain words and links, with nothing in it that reports back when it is opened,
// and a link in each one that stops it (/api/briefing/stop, signed for the person: briefingStopToken). Never an empty one.
import { createHmac, timingSafeEqual } from "node:crypto";

import { db } from "@/lib/db";
import { labelWords } from "@/lib/posts/labels";
import { excerpt, placeWord, postKind } from "@/lib/site/format";
import { sendMail } from "@/lib/site/mail";
import { siteBase } from "@/lib/site/share";
import { quietFor, quietWhere } from "@/lib/moderation/mutes";
import { notify } from "@/lib/notifications";
import { hourIn } from "@/lib/notifications/quiet";
import { hideWhoAndWhere, placeShown } from "@/lib/posts/anonymous";
import { cardSelect, type PostCard } from "@/lib/posts/queries";

export const BRIEFING_POSTS = 8;
const LOOKED_AT = 200;
/** It is not sent again within this long of the last one. */
const BRIEFED_HOURS = 20;

/** The order a briefing is in: verified first, then disputed and unverified by their evidence, the newest first. */
export function briefingOrder(posts: readonly PostCard[]): PostCard[] {
  const rank = (post: PostCard) => (post.status === "VERIFIED" ? 0 : 1);
  return [...posts].sort((a, b) => rank(a) - rank(b) || b.visibilityScore - a.visibilityScore || b.createdAt.getTime() - a.createdAt.getTime());
}

/** The briefing for someone (null: someone signed out, who is given the day's verified reports). */
export async function briefingFor(viewerId: string | null, now = new Date()): Promise<{ posts: PostCard[]; own: boolean }> {
  const since = new Date(now.getTime() - 86_400_000);
  const live = { parentId: null, removedAt: null, createdAt: { gt: since }, status: { not: "FALSE" as const } };
  const quiet = await quietFor(viewerId);
  const keep = { AND: [placeShown(now), quietWhere(quiet)] };
  let posts: PostCard[] = [];
  if (viewerId) {
    const [me, follows, joined] = await Promise.all([
      db.user.findUnique({ where: { id: viewerId }, select: { homeLocationId: true } }),
      db.follow.findMany({ where: { followerId: viewerId, OR: [{ userId: { not: null } }, { locationId: { not: null } }] }, select: { userId: true, locationId: true } }),
      db.communityMember.findMany({ where: { userId: viewerId }, select: { communityId: true } }),
    ]);
    const people = follows.flatMap((one) => (one.userId ? [one.userId] : []));
    const places = [...follows.flatMap((one) => (one.locationId ? [one.locationId] : [])), ...(me?.homeLocationId ? [me.homeLocationId] : [])];
    const communities = joined.map((one) => one.communityId);
    if (people.length || places.length || communities.length) {
      posts = await db.post.findMany({
        where: { AND: [{ ...live, OR: [{ authorId: { in: people }, anonymous: false }, { locationId: { in: places } }, { communityId: { in: communities } }] }, keep] },
        orderBy: { createdAt: "desc" },
        take: LOOKED_AT,
        select: cardSelect,
      });
    }
  }
  const own = posts.length > 0;
  if (!own) posts = await db.post.findMany({ where: { AND: [{ ...live, status: "VERIFIED" }, keep] }, orderBy: { createdAt: "desc" }, take: LOOKED_AT, select: cardSelect });
  return { posts: hideWhoAndWhere(briefingOrder(posts).slice(0, BRIEFING_POSTS), viewerId, now), own };
}

/** Tells the people whose hour it is that their briefing is ready. Run hourly (lib/site/housekeeping.ts). */
export async function sendBriefings(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - BRIEFED_HOURS * 3_600_000);
  const people = await db.user.findMany({ where: { briefingHour: { not: null }, OR: [{ briefedAt: null }, { briefedAt: { lt: before } }] }, select: { id: true, briefingHour: true, briefingZone: true, briefingEmail: true, email: true } });
  let told = 0;
  for (const person of people) {
    if (hourIn(person.briefingZone, now) !== person.briefingHour) continue;
    await db.user.update({ where: { id: person.id }, data: { briefedAt: now } });
    if (await notify({ userId: person.id, kind: "BRIEFING" })) told += 1;
    // (and by email, for someone who asked for that)
    if (person.briefingEmail && person.email) {
      await mailBriefing(person.id, person.email, person.briefingZone, now).catch((error: unknown) => console.error("[briefing] an email could not be sent", error instanceof Error ? error.message : error));
    }
  }
  return told;
}

/** The secret part of the link that stops someone's briefing emails: only the one it was sent to has it. */
export function briefingStopToken(userId: string): string {
  return createHmac("sha256", process.env.AUTH_SECRET ?? "wepeop-briefing").update(`briefing-stop:${userId}`).digest("base64url");
}

export function briefingStopValid(userId: string, token: string): boolean {
  const wanted = Buffer.from(briefingStopToken(userId));
  const given = Buffer.from(token);
  return wanted.length === given.length && timingSafeEqual(wanted, given);
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escaped = (text: string) => text.replace(/[&<>"']/g, (one) => ENTITIES[one] ?? one);

/** The day as the person says it, in their own time zone. */
function dayIn(zone: string | null, now: Date): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: zone || "UTC" }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(now);
  }
}

/** A briefing as an email: each post's title, label, what and where, and link; plain words, and the same as a simple page. */
export function briefingEmail(posts: readonly PostCard[], base: URL, stop: string, now: Date, zone: string | null = null): { subject: string; text: string; html: string } {
  const subject = `Your WePeop briefing, ${dayIn(zone, now)}`;
  const items = posts.map((post) => ({
    title: post.headline || excerpt(post.body, 120),
    about: `${labelWords(post.status, post.stance)} · ${postKind(post)}${post.location ? ` ${placeWord(post.type)} ${post.location.name}` : ""}`,
    url: new URL(`/post/${post.id}`, base).toString(),
  }));
  const all = new URL("/briefing", base).toString();
  const why = "You get this because you asked for the daily briefing by email in WePeop's Settings.";
  const text = [subject, "", ...items.flatMap((item, at) => [`${at + 1}. ${item.title}`, `   ${item.about}`, `   ${item.url}`, ""]), `All of it, on WePeop: ${all}`, "", why, `Stop these emails: ${stop}`].join("\n");
  const html = [
    `<!doctype html><html lang="en"><body style="margin:0;padding:24px 16px;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#111513;background:#ffffff">`,
    `<h1 style="font-size:20px;margin:0 0 16px">${escaped(subject)}</h1><ol style="padding-left:20px;margin:0">`,
    ...items.map((item) => `<li style="margin:0 0 14px"><a href="${escaped(item.url)}" style="color:#076b35;font-weight:600">${escaped(item.title)}</a><br><span style="color:#5c635f;font-size:14px">${escaped(item.about)}</span></li>`),
    `</ol><p><a href="${escaped(all)}" style="color:#076b35">All of it, on WePeop</a></p>`,
    `<p style="color:#5c635f;font-size:13px">${escaped(why)} <a href="${escaped(stop)}" style="color:#5c635f">Stop these emails</a>.</p></body></html>`,
  ].join("");
  return { subject, text, html };
}

/** Sends someone their briefing by email: whether it went (not when there is nothing in it). */
async function mailBriefing(userId: string, to: string, zone: string | null, now: Date): Promise<boolean> {
  const { posts } = await briefingFor(userId, now);
  if (!posts.length) return false;
  const base = siteBase();
  const stop = new URL(`/api/briefing/stop?${new URLSearchParams({ u: userId, t: briefingStopToken(userId) })}`, base).toString();
  // (a mail program's own "Unsubscribe", in one click: RFC 8058)
  return sendMail({ to, ...briefingEmail(posts, base, stop, now, zone), headers: { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
}
