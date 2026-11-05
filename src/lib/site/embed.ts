// A post on a news website (the owner, 5 November 2026: "Embeds for news websites: a verified post embedded with its
// label and credit"). /embed/<id> (app/embed/[id]/route.ts) is a small page of its own that any site may show in a
// frame: the post's label as it is now (when it changes here, it changes there), its headline and the start of it, its
// first picture, who reported it and who checked it, and a link back. Any post may be embedded, not only a verified
// one: its label goes with it everywhere it is shown, so an unconfirmed report is never passed off as more.
//
// It runs nothing and keeps nothing: no script, no cookie, nothing about the reader is read, so every reader of the
// news site is sent the same page, and a frame of it cannot be used to have anyone press anything here (every other
// page of the site refuses to be framed: next.config.ts, proxy.ts). The oEmbed answer (app/api/oembed/route.ts) gives
// a newsroom's publishing tools the same frame from the post's link.
import type { PostStatus, Stance, VerifierKind } from "@/generated/prisma/client";
import { ANONYMOUS_NAME, placeHeld } from "@/lib/posts/anonymous";
import { labelWords, STANCE_MEANING, STATUS_MEANING } from "@/lib/posts/labels";
import { verifierPhrase } from "@/lib/posts/verification";
import { APP_NAME } from "@/lib/site/app";
import { excerpt, plural } from "@/lib/site/format";
import { siteBase } from "@/lib/site/share";

/** The frame's width (it narrows to fit a smaller column), and its height: the card's lines are cut to fit it. */
export const EMBED_WIDTH = 550;
export const embedHeight = (picture: boolean): number => (picture ? 520 : 330);

/** What the card is made from (app/embed/[id]/route.ts reads it). */
export type EmbedRow = {
  id: string;
  headline: string | null;
  body: string;
  status: PostStatus;
  stance: Stance | null;
  createdAt: Date;
  anonymous: boolean;
  sensitive: boolean;
  placeShownAt: Date | null;
  location: { name: string } | null;
  author: { username: string | null; displayName: string | null };
  media: { id: string; kind: string; altText: string | null }[];
  claims: { independentSourceCount: number }[];
  verifications: { kind: VerifierKind; verifier: { username: string | null; displayName: string | null } }[];
};

const html = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const named = (person: { username: string | null; displayName: string | null }, fallback: string) => person.displayName || (person.username ? `@${person.username}` : fallback);

/** The picture the card shows: the post's first picture, or what its video shows first. None for one that may upset. */
export function embedPicture<T extends { kind: string }>(post: { sensitive: boolean; media: readonly T[] }): T | null {
  return post.sensitive ? null : post.media.find((file) => file.kind === "IMAGE" || file.kind === "VIDEO") ?? null;
}

type Embedded = { id: string; headline: string | null; body: string; sensitive: boolean; media: readonly { kind: string }[] };

/** The frame's size: narrower than the card's own if a site asks (the oEmbed answer), never narrower than a phone. */
export function embedSize(post: Embedded, width = EMBED_WIDTH): { width: number; height: number } {
  return { width: Math.round(Math.min(EMBED_WIDTH, Math.max(280, width))), height: embedHeight(Boolean(embedPicture(post))) };
}

/** The code a website pastes in to show the post. */
export function embedCode(post: Embedded, width = EMBED_WIDTH): string {
  const src = new URL(`/embed/${post.id}`, siteBase()).toString();
  const title = `${APP_NAME}: ${post.headline || excerpt(post.body, 80)}`;
  const size = embedSize(post, width);
  return `<iframe src="${html(src)}" width="${size.width}" height="${size.height}" title="${html(title)}" style="border:0;max-width:100%" loading="lazy"></iframe>`;
}

const COLOURS = {
  light: { paper: "#ffffff", ink: "#111513", soft: "#5c635f", rule: "#e4e7e5", brand: "#076b35", VERIFIED: ["#0b5a3d", "#d3ecdc"], UNVERIFIED: ["#6b4200", "#f8e5b8"], DISPUTED: ["#434846", "#e7e9e8"], FALSE: ["#8a1621", "#f6d9dc"], OPINION: ["#1a4a8a", "#dde8f7"] },
  dark: { paper: "#0f1110", ink: "#f2f4f3", soft: "#a9b0ac", rule: "#2c302e", brand: "#5cd69b", VERIFIED: ["#8fdcb3", "#153727"], UNVERIFIED: ["#f2cf7e", "#40300f"], DISPUTED: ["#d4d7d5", "#303432"], FALSE: ["#ffadb4", "#4a1a20"], OPINION: ["#a9c9f5", "#1c2b44"] },
} as const;

// (each label's own shape, as components/posts/status-label.tsx draws it: none is told apart by colour alone)
const SHAPE = {
  VERIFIED: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.6 8.2l2.3 2.3 4.5-4.8" fill="none" stroke="var(--label-bg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  UNVERIFIED: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 4.8V8l2.2 1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  DISPUTED: '<path d="M2 5.5h9M8.5 2.5l3 3-3 3M14 10.5H5M7.5 7.5l-3 3 3 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  FALSE: '<circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2" fill="none" stroke="var(--label-bg)" stroke-width="2" stroke-linecap="round"/>',
  OPINION: '<path d="M3 3h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7.5l-3 2.5V11H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
} as const;

function page(title: string, theme: "light" | "dark", label: keyof typeof SHAPE | null, inside: string): string {
  const colours = COLOURS[theme];
  const [labelInk, labelBg] = label ? colours[label] : [colours.ink, colours.rule];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${html(title)}</title>
<style>
@font-face { font-family: Figtree; src: url(/fonts/Figtree-Variable.woff2) format("woff2"); font-weight: 300 900; font-display: swap; }
:root { color-scheme: ${theme}; --paper: ${colours.paper}; --ink: ${colours.ink}; --soft: ${colours.soft}; --rule: ${colours.rule}; --brand: ${colours.brand}; --label-ink: ${labelInk}; --label-bg: ${labelBg}; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body { font: 15px/1.4 Figtree, system-ui, sans-serif; color: var(--ink); background: var(--paper); }
a { color: var(--brand); }
.card { height: 100%; display: flex; flex-direction: column; gap: 10px; padding: 16px; border: 1px solid var(--rule); border-radius: 16px; overflow: hidden; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.name { font-size: 17px; font-weight: 800; text-decoration: none; }
.label { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; background: var(--label-bg); color: var(--label-ink); font-size: 13px; font-weight: 700; }
.label svg { width: 14px; height: 14px; }
.cut { display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }
h1 { margin: 0; font-size: 19px; line-height: 1.3; font-weight: 800; -webkit-line-clamp: 3; }
h1 a { color: inherit; text-decoration: none; }
p { margin: 0; }
.body { -webkit-line-clamp: 3; }
.picture { position: relative; display: block; flex: none; height: 180px; border-radius: 12px; overflow: hidden; background: var(--rule); }
.picture img { display: block; width: 100%; height: 100%; object-fit: cover; }
.play { position: absolute; inset: 0; margin: auto; width: 48px; height: 48px; border-radius: 50%; background: rgba(0, 0, 0, 0.6); }
.play::after { content: ""; position: absolute; left: 19px; top: 14px; border-style: solid; border-width: 10px 0 10px 16px; border-color: transparent transparent transparent #fff; }
.small { font-size: 13px; color: var(--soft); }
.checked { -webkit-line-clamp: 2; }
.foot { margin-top: auto; display: flex; justify-content: space-between; gap: 8px; padding-top: 10px; border-top: 1px solid var(--rule); font-size: 13px; }
</style>
</head>
<body>
${inside}
</body>
</html>
`;
}

const away = (href: string, text: string, className = "") => `<a href="${html(href)}" target="_blank" rel="noopener"${className ? ` class="${className}"` : ""}>${text}</a>`;

/** The card, as the page a frame shows. `now`: whether its place may be said yet (lib/posts/anonymous.ts). */
export function embedPage(post: EmbedRow, theme: "light" | "dark" = "light", now = new Date()): string {
  const base = siteBase();
  const link = new URL(`/post/${post.id}`, base).toString();
  const words = labelWords(post.status, post.stance);
  const shown = words === "Opinion" ? "OPINION" : post.status;
  const meaning = shown === "OPINION" ? STANCE_MEANING.OPINION : STATUS_MEANING[post.status];
  // (an anonymous post is by "Anonymous source", and a place still held back is not said: lib/posts/anonymous.ts)
  const by = post.anonymous ? ANONYMOUS_NAME : named(post.author, "A reporter");
  const place = placeHeld(post, now) ? null : post.location?.name ?? null;
  const day = post.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const picture = embedPicture(post);
  // (Verified: by whom, or by what; any other label: what it means, so a reader of the news site knows)
  const decision = post.verifications[0] ?? null;
  const independent = Math.max(0, ...post.claims.map((claim) => claim.independentSourceCount));
  const checked =
    post.status !== "VERIFIED" || shown === "OPINION"
      ? meaning
      : decision
        ? `Checked by ${named(decision.verifier, "a verifier")}, ${verifierPhrase(decision.kind)}.`
        : `Every claim in it is backed by independent sources${independent ? ` (${plural(independent, "independent source")})` : ""}.`;
  const headline = post.headline || excerpt(post.body, 140);
  const inside = [
    '<article class="card">',
    `<div class="top">${away(base.toString(), APP_NAME, "name")}<span class="label" title="${html(meaning)}"><svg viewBox="0 0 16 16" aria-hidden="true">${SHAPE[shown]}</svg>${html(words)}</span></div>`,
    `<h1 class="cut">${away(link, html(headline))}</h1>`,
    post.headline ? `<p class="body cut">${html(excerpt(post.body, 320))}</p>` : "",
    picture
      ? `<a class="picture" href="${html(link)}" target="_blank" rel="noopener"><img src="/media/${html(picture.id)}/small" alt="${html(picture.altText || (picture.kind === "VIDEO" ? "The start of its video" : "A picture with the post"))}">${picture.kind === "VIDEO" ? '<span class="play" aria-hidden="true"></span>' : ""}</a>`
      : post.sensitive && post.media.length ? `<p class="small">It may be upsetting: its pictures are on the post.</p>` : "",
    `<p class="small">Reported by ${html(by)}${place ? ` · ${html(place)}` : ""} · ${html(day)}</p>`,
    `<p class="small checked cut">${html(checked)}</p>`,
    `<div class="foot"><span class="small">Its label is kept up to date here.</span>${away(link, `View on ${APP_NAME}`)}</div>`,
    "</article>",
  ].filter(Boolean).join("\n");
  return page(`${headline} · ${APP_NAME}`, theme, shown, inside);
}

/** What a frame shows when the post is not there to show (taken down, a reply, or never was). */
export function embedGone(theme: "light" | "dark" = "light"): string {
  const base = siteBase().toString();
  return page(APP_NAME, theme, null, `<article class="card"><div class="top">${away(base, APP_NAME, "name")}</div><p>This post is not on ${APP_NAME} now.</p></article>`);
}
