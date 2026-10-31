// A verified post as a picture to share (the owner's spec, 29 October 2026: "Shareable verified cards: when something is
// confirmed, generate a clean card with the verification label and sources for sharing"): its headline, its label, who
// verified it and what they checked, and where its sources are from. Only a post labelled Verified has one: any other
// would travel without what says it is not confirmed. It is also the picture another app shows with a link to a
// verified post (generateMetadata, ../page.tsx).
import { ImageResponse } from "next/og";

import { db } from "@/lib/db";
import { ANONYMOUS_NAME, placeHeld } from "@/lib/posts/anonymous";
import { verifierPhrase } from "@/lib/posts/verification";
import { excerpt, plural } from "@/lib/site/format";
import { siteBase } from "@/lib/site/share";
import { hostOf } from "@/lib/site/text";

const PAPER = "#ffffff";
const INK = "#111513";
const SOFT = "#5c635f";
const BRAND = "#038245";
const VERIFIED_INK = "#0b5a3d";
const VERIFIED_BG = "#d3ecdc";

export async function GET(_request: Request, { params }: RouteContext<"/post/[id]/card">) {
  const { id } = await params;
  const post = await db.post.findUnique({
    where: { id },
    select: {
      id: true,
      headline: true,
      body: true,
      status: true,
      stance: true,
      removedAt: true,
      anonymous: true,
      placeShownAt: true,
      location: { select: { name: true } },
      author: { select: { username: true, displayName: true } },
      claims: { select: { independentSourceCount: true } },
      verifications: { where: { withdrawnAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { kind: true, note: true, sources: true, verifier: { select: { username: true, displayName: true } } } },
    },
  });
  if (!post || post.removedAt || post.status !== "VERIFIED" || post.stance === "OPINION") return new Response("There is no card for that post.", { status: 404 });
  const decision = post.verifications[0] ?? null;
  const sources = decision ? [...new Set(decision.sources.map((source) => hostOf(source) || source))].slice(0, 3) : [];
  const independent = Math.max(0, ...post.claims.map((claim) => claim.independentSourceCount));
  // (an anonymous post is by "Anonymous source", and a place still held back is not said: lib/posts/anonymous.ts)
  const by = post.anonymous ? ANONYMOUS_NAME : post.author.displayName || (post.author.username ? `@${post.author.username}` : "A reporter");
  const place = placeHeld(post) ? null : post.location;
  const checked = decision
    ? `${decision.verifier.displayName || (decision.verifier.username ? `@${decision.verifier.username}` : "A verifier")}, ${verifierPhrase(decision.kind)}: “${excerpt(decision.note, 150)}”`
    : `Every claim in it is backed by independent sources${independent ? ` (${plural(independent, "independent source")})` : ""}.`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "56px 64px", background: PAPER, color: INK, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 700, color: BRAND, letterSpacing: "-0.01em" }}>Prosophic</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 24px", borderRadius: 999, background: VERIFIED_BG, color: VERIFIED_INK, fontSize: 32, fontWeight: 700 }}>
            <svg width="32" height="32" viewBox="0 0 16 16">
              <circle cx="8" cy="8" r="7" fill={VERIFIED_INK} />
              <path d="M4.6 8.2l2.3 2.3 4.5-4.8" fill="none" stroke={VERIFIED_BG} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Verified
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", fontSize: 58, fontWeight: 700, lineHeight: 1.12 }}>{post.headline || excerpt(post.body, 110)}</div>
          <div style={{ display: "flex", fontSize: 28, color: SOFT }}>{`Reported by ${by}${place ? ` · ${place.name}` : ""}`}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, borderTop: `3px solid ${INK}`, paddingTop: 22 }}>
          <div style={{ display: "flex", fontSize: 26, lineHeight: 1.35 }}>{checked}</div>
          {/* (each on a line of its own: a long one never runs into the other) */}
          {sources.length || independent ? (
            <div style={{ display: "flex", fontSize: 24, color: SOFT }}>{sources.length ? `Sources: ${sources.join(", ")}` : plural(independent, "independent source")}</div>
          ) : null}
          <div style={{ display: "flex", fontSize: 22, color: SOFT }}>{`${siteBase().host}/post/${post.id}`}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, headers: { "cache-control": "public, max-age=600" } },
  );
}
