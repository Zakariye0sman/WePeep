@AGENTS.md

# WePeep — rules for every change

WePeep is a news app. It should feel like a calm, trustworthy newspaper on a phone, not a startup template. Follow
these rules for every UI or copy change. (The owner, 8 November 2026.)

## Never change without asking
- The reliability / evidence score calculation. Show the change first.
- Behaviour, when the task is a visual or copy change.

## Colour
- White background. Near-black text.
- #08753A green for actions and the brand.
- Cream #FAF8EE only in logo areas.
- Red only for errors and serious alerts.
- No gradients, no glows. No colours outside the theme tokens.

## Type
- Figtree for everything. Bagel Fat One only for the WePeep logo.
- A small monospace font for timestamps, datelines and counts (e.g. `14:12 · LAKE ST`).
- Hierarchy comes from size and weight, not boxes, shadows or colour.
- Use the type scale only; no one-off sizes.

## Layout
- Thin dividing lines between items, not shadowed cards.
- Two corner radii only: one for cards and sheets, one for small items.
- Two shadow sizes only, and only on things that float (sheets, menus).
- Left-align text. Centre only empty states and single-action screens.
- Spacing scale: 4 / 8 / 12 / 16 / 24 / 32. No other values.

## Icons and controls
- One icon set, stroke weight 2. No emoji in the interface.
- One button system: primary, secondary, quiet, destructive. No text links acting as buttons.
- Custom skeletons, focus rings and toasts that match the theme; no library defaults.

## Words
- Short, plain, specific, calm newsroom voice.
- Banned: seamless, empower, revolutionize, unlock, elevate, all-in-one, "Welcome to WePeep!"
- No exclamation marks in system messages.
- Empty and error states say what happened and what to do: "No reports within 1 mile in the last hour. Widen the
  area?" not "Nothing here yet!"
- Times and places are always specific: "Filmed 2:14 pm · Lake St & Hiawatha".
- Never call media "true" or "verified real".
- Every word a reader sees goes through `t()` (server: `serverT()`, phone: `useT()`) with its Spanish in
  `src/lib/site/words-es.ts`.

## Motion
- Only where it explains something (a sheet opening, the score updating).
- Fast and subtle. Respect reduced-motion settings.

## Content
- Sample and demo posts look like real local reports and are clearly marked as examples. No fake stats anywhere.
- The app name is WePeep.

## Safety on the map (never trade these for looks)
- Reports sit at the delayed place, rounded to a block or area, unless the reporter chose an exact position.
- Anonymous posts are never exact. No live locations, ever. No layer of people or reporters.
