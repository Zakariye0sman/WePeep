# Social

What the owner's spec of 29 October 2026 asked for under messaging, social and stories, as built in batch 7 (B7). The code is in `src/lib/social/` and `src/lib/stories/`. Stories themselves are in [Stories](stories.md).

Stories, with close friends, polls and questions on them and highlights, and broadcast channels were closed on 5 November 2026 ([closed features](../decisions/closed-features.md)).

## Notes above the Inbox

A line of up to 60 characters, up for 24 hours, seen above the Inbox by the people one follows who follow one back (`User.note`, `noteAt`; `src/lib/social/notes.ts`). A tap on someone's note opens a message to them. Only the latest is kept.

## The local reporter directory

"Reporters here" on a place's page (`?reporters=1` on the place's own page since 5 November 2026, `src/components/places/place-reporters.tsx`, `src/lib/social/directory.ts`): who reported from the place or within 25 km in the last 90 days, the most verified reports first, then the most accurate, then the latest report. Never on the strength of anonymous reports, never someone who chose not to be found by a search, never across a block. How much anyone posts, and how many follow them, play no part.

## Communities

Groups for a place or a topic (`Community`, `/communities`, `/c/<slug>`; `src/lib/social/communities.ts`). Anyone signed in may start one (ten at most); its page is open to read. Members post in it from the editor ("Post in"): the post is public as every post is, and on the community's page too, and what is posted in the communities someone joined is in their Following feed. Its starter is its admin: they can take a post out of it (the post stays up, outside it), take a member out, and make another member an admin; the last admin cannot leave while others are in it. A report whose place is still held back is not listed, and does not say its community, until its place is shown: a local community's name would say where it was made.

## Finding friends

You, "Find friends" (Search, "People you know" (`/search#people-you-know`), `src/lib/social/find.ts`). Only people who switched on "Let people who have my email address find me" can be found (off unless switched on; a fingerprint of their address is kept only while it is on). The phone's contact picker where there is one (Chrome on Android), or addresses pasted in; the phone sends SHA-256 fingerprints of the addresses, never the addresses, and the server keeps nothing of them. Five searches a day, 500 addresses a search. Inviting friends is the share button on the You screen.

## Not built

Stories tied to an event (an event's page is that live record), live streaming (the owner's decision (a)), and text-message or phone-number matching (a paid service).
