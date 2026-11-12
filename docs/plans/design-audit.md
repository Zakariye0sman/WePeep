# Design audit (step 1) and plan (step 3)

8 November 2026. The rules this measures against are in `CLAUDE.md`. Measured over `src/` by script (counts are
uses in code, comments left out), then checked by hand where a count could mislead. **Stop: nothing below is changed
until the owner approves.** No score logic or behaviour changes in any of it.

## Findings

| # | Finding | Where (most uses) | Rating |
| --- | --- | --- | --- |
| 1 | **Seven corner radii** where the rules allow two: `rounded-full` ×146, `rounded-2xl` ×115, `rounded` ×38, `rounded-lg` ×28, `rounded-xl` ×15, `rounded-md` ×7 | capture.tsx, clip-feed.tsx, post/[id]/page.tsx, composer.tsx, news-map.tsx, messages/[id]/page.tsx | High |
| 2 | **Six shadow sizes** (`shadow`, `-sm`, `-md`, `-lg`, `-xl`, `-2xl`), some on things that do not float | globals.css (13), clip-feed.tsx (10), post page, news-map.tsx | High |
| 3 | **Eight icon stroke weights**: 2 ×63, but also 2.4 ×16, 2.2 ×6, 1.75, 1.8, 1.5, 2.6, 1.7 | capture.tsx (16), badge.tsx, picture-editor.tsx, status-label.tsx, news-map.tsx, message-form.tsx | High |
| 4 | **Glass and glow:** `backdrop-blur` ×30, gradients ×8, `drop-shadow` ×6 (mostly over video, for legibility) | capture.tsx, clip-feed.tsx, news-map.tsx, discover | High |
| 5 | **No news-wire type for times and counts**: `font-mono` appears 16 times, not as a system | post card, clips, map markers | Medium |
| 6 | **Text links acting as buttons**: 25 `<button className="link">` ("Remove", "Cancel", "Take it out", "Clear") | composer, file-row, message-form, clip-panels, watched, save-folder-picker, app-lock, calm, onboarding, capture, post page | Medium |
| 7 | **Off-scale spacing**: 244 uses of 34 values outside 4/8/12/16/24/32 (`mt-5` ×61, `pl-5` ×30, `gap-1.5` ×24, `py-1.5`, `py-0.5`…) | settings (27), clip-feed (14), events (11), news-map (10), profile (9) | Medium |
| 8 | **One-off text sizes**: `text-[0.8125rem]` ×7, `text-[0.9375rem]` ×6, `text-[0.6875rem]` ×4, `text-[1.0625rem]`, `text-[10px]` | post-card.tsx (6), profile, clip-feed, capture | Medium |
| 9 | **Vague empty states**: "Nothing yet" ×6, "No clips yet.", "Nothing here yet", "No communities yet.", "No reports yet.", "No conversations yet.", "No tips yet." | events/[id] (3), inbox (2), home, communities, profile | Medium |
| 10 | **Emoji used as interface**: ✓ and ✕ as icons (poll, credibility, composer's remove-answer, messages); emoji on the setup genre chips ("🔬 Science") | poll.tsx, credibility.tsx, composer.tsx, messages page, genre choices | Medium |
| 11 | **Centred text** in 36 places; most are over video or on single-action screens (allowed), a few on Inbox, profile and You are not | inbox, u/[username], you | Low |
| 12 | Focus rings are the theme's own (`--focus`, 2px), not browser defaults | globals.css | No change |
| 13 | Hype words: none in the interface ("unlock" is the app lock's own word). No exclamation marks in system messages. | — | No change |
| 14 | Demo data: the seed uses `.example` addresses and its Breakdowns say "This is demo data"; demo posts themselves are not marked as examples on their cards | prisma/seed.ts | Low |

To decide with the owner: message reactions and the comments' quick emoji are what people type and send, not the
interface's own; the plan keeps them. Avatars and round icon buttons are circles, which is a shape, not a third
radius; the plan keeps `rounded-full` only for those.

## Plan, smallest and most visible first

| Step | Screen or part | What changes | Estimate |
| --- | --- | --- | --- |
| 1 | Theme (`globals.css`, Tailwind tokens) | Two radii (`--radius-card` 12px, `--radius-small` 6px), two shadows (`--shadow-float`, `--shadow-menu`), a type scale with `--font-mono` for times and counts | 1 hour |
| 2 | Icons | Every stroke to 2; ✓ and ✕ to icons | 1 hour |
| 3 | Empty states | Each says what happened and what to do (for example "No reports within 5 km this week. Widen the area?") | 1–2 hours |
| 4 | Post card and post page | Lines between items instead of boxes, mono datelines ("14:12 · LAKE ST"), the one-off sizes onto the scale | 2–3 hours |
| 5 | Clips and camera | Solid dark scrims instead of blur and drop shadows over video; radii and strokes | 2 hours |
| 6 | Buttons | The 25 link-buttons onto the quiet button variant | 1 hour |
| 7 | Map | Markers onto one shape family (with the map plan, `docs/plans/map.md`) | with the map work |
| 8 | Spacing | Off-scale values onto 4/8/12/16/24/32, screen by screen | 3–4 hours |
| 9 | Demo posts | Marked "Example" on their cards | 30 minutes |

After each screen: a short list of what changed, as the owner asked.

## Status (12 November 2026)

Approved 8 November 2026. Done: steps 1–3 (d1561c7: the two radii and two shadows are the theme's tokens, so every
`rounded-*` and `shadow-*` class gives one of them), steps 4–6, 8 and 9 (7546293), and the strokes the first pass
missed: the tabs, the rows, the status marks and the embedded labels are 2 now. The emoji on the genre pills (setting
up, Settings, the camera, "You're all set") are gone: the pills are words. Step 7, the map's marks, is done with the map redesign (one family, every stroke 2:
`src/components/maps/marks.ts`). Finding 11 is settled: what stays centred is a number in a badge, a bar's own title (the Inbox's, as the owner had it), a profile's counts and the small cards of similar accounts; the one paragraph that was centred, You's closing line, is left-aligned. Nothing of the plan is left.
