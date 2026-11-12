// What the marks on the Discover map look like, written out as HTML (the map draws them, not React; their look is in
// globals.css, "Maps"). One family (the owner's map spec, 8 November 2026; docs/plans/map.md steps 3 and 4):
//   - a disc: the post's picture, or its video's first moment (blurred when it is upsetting to see), or else its kind's
//     sign; ringed in the colour of its label, with the label's own shape on it, as on a card, so that none is told
//     apart by colour alone; a kind other than a report has its sign on it too; what plays has a play mark;
//   - its size says how much evidence is behind it (markSize), how strongly it is drawn says how new it is
//     (markStrength); one this phone has not opened yet has a dot (read from the phone's own list: never sent);
//   - how many it holds, or, on an event's map, the report's number in the order they came;
//   - an event: a disc with a dashed ring and how many reports it has; something official: its own sign; a place the
//     reader watches: a small ring.
// Every word in it is the site's own or escaped; a feed's or a post's text never goes into the HTML unescaped.
import { layerRank, markSize, markStrength, type MapLabel, type MapLayer, type MapPost } from "@/lib/places/map-layers";
import type { MapMark } from "@/lib/places/map-clusters";
import type { OfficialKind } from "@/lib/places/official";

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** A drawn mark: its HTML, look, size, place in the order (higher on top), and its name for a screen reader. */
export type Drawn = { key: string; latitude: number; longitude: number; html: string; className: string; size: number; order: number; name: string; strength?: number; onPress?: () => void };

const svg = (paths: string, viewBox = "0 0 24 24") => `<svg viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

/** Each label's own shape, as on a card (components/posts/status-label.tsx), on its colour. */
const LABEL_SHAPE: Record<MapLabel, string> = {
  VERIFIED: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.6 8.2l2.3 2.3 4.5-4.8" fill="none" stroke="var(--badge-bg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  UNVERIFIED: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 4.8V8l2.2 1.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  DISPUTED: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 5.5h9M8.5 2.5l3 3-3 3M14 10.5H5M7.5 7.5l-3 3 3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  FALSE: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2" fill="none" stroke="var(--badge-bg)" stroke-width="2" stroke-linecap="round"/></svg>',
  OPINION: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7.5l-3 2.5V11H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
};
const LABEL_CLASS: Record<MapLabel, string> = { VERIFIED: "label-verified", UNVERIFIED: "label-unverified", DISPUTED: "label-disputed", FALSE: "label-false", OPINION: "label-opinion" };

/** Each kind's sign: a report's sheet of writing, a local issue's spanner, an appeal's paw or person, a gathering's
 *  calendar, a request's question. */
export const KIND_SIGN: Record<"reports" | "issues" | "pet" | "person" | "gatherings" | "requests" | "events" | "watched", string> = {
  reports: svg('<path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/>'),
  issues: svg('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>'),
  pet: svg('<circle cx="7" cy="9" r="1.75"/><circle cx="12" cy="6.5" r="1.75"/><circle cx="17" cy="9" r="1.75"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 1.5-1.5 2-4 2s-4-.5-4-2z"/>'),
  person: svg('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  gatherings: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  requests: svg('<path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7v.5M12 17.5v.1"/><circle cx="12" cy="12" r="9"/>'),
  events: svg('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  watched: svg('<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>'),
};

const OFFICIAL_SHAPES: Record<OfficialKind, string> = {
  warning: '<path d="M12 4 3 20h18zM12 10v5M12 17.5v.1"/>',
  closure: '<circle cx="12" cy="12" r="8.5"/><path d="M7.5 12h9"/>',
  shelter: '<path d="M4 11.5 12 4l8 7.5M6.5 10v10h11V10"/>',
  earthquake: '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
};

const signOf = (post: MapPost) => (post.layer === "appeals" ? (post.appeal === "MISSING_PERSON" ? KIND_SIGN.person : KIND_SIGN.pet) : KIND_SIGN[post.layer]);

/** Where a layer is drawn: the first of them on top (selected marks above all). */
export const orderOf = (layer: MapLayer) => 100 - layerRank(layer) * 10;

/**
 * A mark for posts (one, or a group). `number`: on an event's map, the number of its first report. `seen`: whether this
 * phone has opened its post on top. `chosen`: it is the one the reader picked.
 */
export function postMark(mark: MapMark, options: { now: number; seen: boolean; chosen: boolean; number?: number | null }): Omit<Drawn, "onPress"> {
  const [first] = mark.news;
  const size = markSize(Math.max(...mark.news.map((one) => one.evidence))) + (mark.count > 1 ? 4 : 0);
  const face = first.media
    ? `<img src="/media/${encodeURIComponent(first.media.id)}/small" alt="" draggable="false"${first.sensitive ? ' class="mark-blur"' : ""}>`
    : `<span class="mark-sign">${signOf(first)}</span>`;
  const kind = first.media && first.layer !== "reports" ? `<span class="mark-kind" aria-hidden="true">${signOf(first)}</span>` : "";
  const moving = first.sort === "clip" || first.media?.kind === "VIDEO" ? '<span class="mark-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></span>' : "";
  const corner = options.number ? `<span class="mark-count mark-number">${options.number}</span>` : mark.count > 1 ? `<span class="mark-count">${mark.count > 99 ? "99+" : mark.count}</span>` : "";
  const fresh = options.seen ? "" : '<span class="mark-new" aria-hidden="true"></span>';
  const place = first.place && mark.news.every((one) => one.place?.slug === first.place!.slug) ? `<span class="mark-name">${escapeHtml(first.place.name)}</span>` : "";
  return {
    key: `post:${mark.news.map((one) => one.id).join(",")}`,
    latitude: mark.latitude,
    longitude: mark.longitude,
    html: `<span class="mark-face ${LABEL_CLASS[first.label]}">${face}</span><span class="mark-label badge ${LABEL_CLASS[first.label]}" aria-hidden="true">${LABEL_SHAPE[first.label]}</span>${kind}${moving}${corner}${fresh}${place}`,
    className: `map-mark mark-${first.layer}${options.chosen ? " mark-chosen" : ""}${options.seen ? " mark-seen" : ""}`,
    size,
    order: options.chosen ? 1000 : orderOf(first.layer),
    strength: Math.min(1, markStrength(options.now - first.at) * (options.seen ? 0.85 : 1)),
    name: "",
  };
}

/** A mark for an event: a dashed ring, its sign, and how many reports it has. */
export function eventMark(event: { id: string; latitude: number; longitude: number; reports: number; serious: boolean }, chosen: boolean): Omit<Drawn, "onPress" | "name"> {
  return {
    key: `event:${event.id}:${event.reports}`,
    latitude: event.latitude,
    longitude: event.longitude,
    html: `<span class="mark-face mark-event-face${event.serious ? " mark-serious" : ""}"><span class="mark-sign">${KIND_SIGN.events}</span></span><span class="mark-count">${event.reports > 99 ? "99+" : event.reports}</span>`,
    className: `map-mark mark-events${chosen ? " mark-chosen" : ""}`,
    size: 48,
    order: chosen ? 1000 : orderOf("events"),
  };
}

/** A mark for something official: only ever these fixed pictures; what the feeds say never goes into this HTML. */
export function officialMark(item: { id: string; kind: OfficialKind; latitude: number; longitude: number }, chosen: boolean): Omit<Drawn, "onPress" | "name"> {
  return {
    key: `official:${item.id}`,
    latitude: item.latitude,
    longitude: item.longitude,
    html: `<span class="mark-face official-mark-face official-mark-${item.kind}">${svg(OFFICIAL_SHAPES[item.kind])}</span>`,
    className: `map-mark mark-warnings${chosen ? " mark-chosen" : ""}`,
    size: 36,
    order: chosen ? 1000 : orderOf("warnings"),
  };
}

/** A mark for a place the reader watches: a small ring with a pin, under everything else. */
export function watchedMark(place: { slug: string; latitude: number; longitude: number }): Omit<Drawn, "onPress" | "name"> {
  return {
    key: `watched:${place.slug}`,
    latitude: place.latitude,
    longitude: place.longitude,
    html: `<span class="mark-face mark-watched-face"><span class="mark-sign">${KIND_SIGN.watched}</span></span>`,
    className: "map-mark mark-watched",
    size: 28,
    order: orderOf("watched"),
  };
}
