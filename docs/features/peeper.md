# Peeper, WePeep's character

**The logo is Peeper beside the name** (the owner, 13 November 2026: "our logo is also Peeper beside the plain green logo";
`components/shell/logo.tsx`): a still drawing, on every page's header like the app's icon, never blinking or moving. It is
the brand mark, not one of Peeper's appearances, so the rules below (never on serious screens) are for the character's
appearances, not the logo.

The owner, 12 November 2026: "incorporate Peeper, our app icon, as well as our character, similar to Snoo for Reddit or
the owl for Duolingo". Peeper is green eyes peeking over a rounded green bar. It is the app's icon and a guide that
shows up in the friendly, in-between moments.

## The ground rules

- A guide, not a reporter: loading, empty screens, joining, celebrations, a break.
- **Never** on breaking news, an emergency, a tragedy or graphic content, and **never** on or near a post's label or how
  well it is supported, so that neither ever looks like a joke or a mascot's opinion. A serious screen carries
  `data-serious` (`src/lib/peeper.ts`): Home's Breaking, a post's page, an event's page, a newsroom story, the clips and
  the Discover map. What shows Peeper on any screen (the pull to refresh) shows its plainer form there; empty states
  show Peeper only where it is asked for.
- Colours: `#08753A` on white or cream; a lighter green (`#5CD69B`) on dark (`--peeper` in `globals.css`).
- Motion is short, and none at all with "reduce motion".

## The drawing

`src/components/peeper/peeper.tsx`, one SVG with props for its mood and size, drawn from the owner's own picture
(`assets/peeper.svg` is the same drawing, for the icons). Only the eyes change:

| Mood | Eyes | Used for |
| --- | --- | --- |
| curious (the default) | looking up and to the side | the opening, loading, most empty screens |
| happy | closed, curved upward | celebrations, all caught up, "You're all set" |
| sleepy | half-closed lids | offline, quiet hours, the day's time limit |
| surprised | bigger pupils, in the middle | the pull to refresh, once pulled far enough |
| confused | pupils looking different ways | 404, an error, a tag with nothing |
| gentle | soft, lowered | a break, Calm mode, the hidden list |

It blinks every four to six seconds (each Peeper in its own time), peeks up from behind its bar as it appears, looks
from side to side while something loads, can follow a finger or the pointer (joining), and, where it is playful, winks
after five quick taps.

## Where it is, screen by screen

What existed before Peeper, and what Peeper does there now:

| Screen | Existed | Peeper |
| --- | --- | --- |
| The opening of the installed app (`components/shell/app-opening.tsx`) | yes: the name | peeks up, blinks once, the name fades in under it |
| The app's icon (every size: `scripts/make-icons.ts`) | yes: the "We" | Peeper on cream; the lighter green on the dark store icon |
| Joining: three steps (`components/accounts/onboarding.tsx`) | yes | one line a step, "Report", "Confirm", "Know", its eyes following the finger |
| "You're all set" (`app/welcome/done`) | yes | happy |
| Permission: the camera refused (`components/camera/capture.tsx`) | yes | looks at a camera |
| Permission: an exact position (the editor) | yes | looks at a pin |
| Permission: notifications on this phone (Settings) | yes | looks at a bell, with why |
| Pull to refresh (`components/shell/pull-to-refresh.tsx`) | yes: arrows | peeks up as it is pulled, looks about while it reads; the arrows on a serious screen |
| Loading more of a feed (`components/feed/more-posts.tsx`) | yes: a spinner | looks about; the spinner on Breaking |
| Empty: Following, nothing new | yes | happy, "You're up to date" |
| Empty: Discover's list, a place, Inbox, Saved, notifications, a profile, people, communities, lists | yes | curious |
| Empty: a tag with no posts | yes | confused |
| Offline (`public/offline.html`) | yes | sleepy: "No connection. Your reports will send when you're back" |
| 404 and a screen that did not load (`app/not-found.tsx`, `app/error.tsx`) | yes | confused |
| Celebrations (`lib/posts/milestones.ts`, notifications) | the first report only | happy, beside: your first report is live, someone nearby confirmed what you saw, 10, 25, 50... confirmed reports, each year of reporting |
| A break, the day's limit (`components/safety/wellbeing.tsx`) | yes | gentle ("You've been following hard news for a while. Take a break?"), sleepy for the limit |
| Settings: quiet hours, Calm mode | yes | sleepy, gentle |

Not built, as the owner's list put them as maybes: a tiny Peeper as a tab's icon (the tabs keep the one set of line
icons, CLAUDE.md), a Peeper in the camera's corner while recording (it must never cover the footage), and Peeper hiding
when the screen is scrolled fast.

Tests: `tests/peeper.test.ts`; the icons, the opening and the offline page in `tests/app.test.ts`.
