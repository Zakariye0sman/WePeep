// What a bubble on the map looks like, written out as HTML (the map draws it, not React): a round picture of the
// newest post at that spot, ringed by what kind of post it is (green, or amber for a local issue: the owner's "custom
// location markers", 22 October 2026), with a play mark when what it shows plays (a clip, or a video), how many posts
// are there, and the place's name under it. The look is in globals.css (".news-bubble"). Shared by every map
// (maps/*-engine.ts, maps/google.ts).
import { onePlace, type Bubble } from "@/lib/places/news-map";

/** How wide a bubble is on the screen, in pixels. */
export const BUBBLE = 56;

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** A post with no picture: a sheet of writing. */
const WRITING = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/></svg>';

export function bubbleHtml(bubble: Bubble): string {
  const [first] = bubble.news;
  // (a small picture made by the site, of a picture or of a video's first moment: app/media/[id]/small)
  const face = first.media ? `<img src="/media/${encodeURIComponent(first.media.id)}/small" alt="" draggable="false">` : WRITING;
  const count = bubble.news.length > 1 ? `<span class="news-bubble-count">${bubble.news.length > 99 ? "99+" : bubble.news.length}</span>` : "";
  const place = onePlace(bubble.news);
  // (a play mark on what plays: a clip, or a post whose picture is a video's first moment; not a photo, whatever the post)
  const moving = first.sort === "clip" || first.media?.kind === "VIDEO" ? '<span class="news-bubble-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>' : "";
  return `<span class="news-bubble-face news-bubble-${first.sort}">${face}</span>${moving}${count}${place ? `<span class="news-bubble-name">${escapeHtml(place.name)}</span>` : ""}`;
}
