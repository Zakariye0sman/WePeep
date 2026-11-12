# The map redesign (plan, approved 8 November 2026; built 12 November 2026)

8 November 2026, from the owner's spec. The spec is kept as written; below is what building it involves, what is
already there, and the few places where it needs a decision or cannot be done as written.

## What exists already
Bubbles of the newest post with a picture, grouping of overlapping bubbles, a heatmap, a time filter, place search,
markers by kind (local issues amber, green once fixed), event replay, official warnings, a list view, Mapbox with an
OpenStreetMap fallback, and the place's delay (positions are held back and shown as the place unless shared exactly).

## Steps

| Step | What | Notes | Estimate |
| --- | --- | --- | --- |
| 1 | **Safety first**: positions rounded to a block or area unless shared exactly; anonymous posts never exact; home protection (a reporter's repeated posts from one spot widen to a larger area); protected places | Home protection: when one reporter has 3 or more posts within 150 m in 30 days, all of them show at 500 m. Protected places need a list: OpenStreetMap's shelters, clinics and social facilities, kept on the server and checked when a post is placed | 1–2 days |
| 2 | **Server-side clustering** by zoom (region, city, neighbourhood, street) | Supercluster on the server, so thousands of reports stay fast | 1 day |
| 3 | **Layers in priority order** (warnings, events, reports, local issues, appeals, gatherings, requests, watched places, heatmap) | One shape family; label by shape and colour as on cards | 2 days |
| 4 | **Marker rules**: size by evidence, age fades, seen vs new, blurred upsetting thumbnails, selected state | Size uses the existing evidence score as it is, unchanged; "seen" is read from the phone's own watch history, never sent | 1 day |
| 5 | **Controls**: top bar search and time (1 hour to All, default 24 hours), filter sheet (kinds, hide unverified), bottom sheet list synced with the map, long-press to report or ask, locate, 3D/2D, reset north | The radius slider goes, as the spec suggests | 2 days |
| 6 | **Event mode**: outline, numbered reports, timeline scrubber (the existing replay), warnings and official responses | | 1–2 days |
| 7 | **Camera-angle cones** on event mode | Needs the direction the phone faced while recording. Browsers rarely give it reliably (iOS asks a separate permission); the native apps can. Build after the native camera | with the apps |
| 8 | **3D buildings and terrain** at street zoom | Mapbox only (the OpenStreetMap fallback is flat); off in less-data mode and with reduced motion | half a day |
| 9 | **Accessibility and offline**: the list as the alternative, "12 reports in view, 3 verified" announced; the last area readable offline | Offline map pictures: Mapbox's terms do not allow keeping its tiles outside its own SDKs, so offline shows the OpenStreetMap fallback from this site's own copy | 1 day |

Status (12 November 2026): approved 8 November 2026 ("only use mapbox, offline no map": the OpenStreetMap fallback and offline maps are gone). Step 1 is done: anonymous posts never exact (the composer let an anonymous post share an exact spot, and the map showed it there); home protection and protected places, with the plan's numbers (3 posts within 150 m in 30 days; shelters, clinics and social facilities within 200 m; widened to 500 m), and any spot not yet checked widened too (`docs/features/safety.md`). Step 2 is done: the marks are grouped on the server for the view and zoom asked for (`/api/map`, `src/lib/places/map-view.ts`, `src/lib/places/map-clusters.ts`; our own grid grouping rather than the supercluster package, which would mean installing a package on a computer where installing is fragile). Steps 3, 4, 5, 6, 8 and 9 are done too (`docs/features/map.md`, "The map since 12 November 2026"), with the design plan's step 7 (one family of marks). Step 7 here, the camera-angle cones, waits for the native apps, as planned.

Decisions for the owner: the 150 m / 500 m home-protection numbers; which kinds of protected place; whether
"Reporters near you" stays a list only (the spec says yes, and the plan keeps any people layer off the map).
