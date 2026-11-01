# Social

What the owner's spec of 29 October 2026 asked for under messaging, social and stories, as built in batch 7 (B7). The code is in `src/lib/social/` and `src/lib/stories/`. Stories themselves are in [Stories](stories.md).

## Close friends

Each person keeps a list (Settings, "Close friends"; `CloseFriend`, 200 at most). A story can be for them alone (the words-story editor and the camera: "Close friends only"; `Story.closeFriends`): nobody else sees it or knows it is there, and its ring has a star for those on the list. Nobody is told they were added or taken off. Posts have no such choice: a report is public.

## On a story

- **A poll** (a question and two different answers) or **a question**, one of the two to a story, for now on a story of words (`src/lib/stories/stickers.ts`).
- A poll is answered once. People see how it stands once they have chosen, its author all along; who chose what is never shown (`StoryVote`).
- A question's answers come to its author as private messages, saying which story (`answerStoryQuestion`).
- **Viewer list: not built.** The spec asks for one, but the owner decided on 22 October 2026 that its author sees how many saw a story, "numbers, never who", and the Privacy Policy says so. Showing who would change that promise, so it waits for the owner to choose.

## Highlights

From one's own story, the star keeps it in a highlight on one's profile: one already made, or a new one with a title (`Highlight`, `Story.highlightId`; 20 at most). It stays there after its day, with its file, until it is taken out; a highlight left empty goes, and its owner can take a whole one away (`deleteHighlight`, `DELETE /api/highlights/<id>`), which ends any story in it already past its day. Anyone who can see the profile can watch it (`/stories/highlight/<id>`), never across a block. A close-friends story cannot go in one.

## Notes above the Inbox

A line of up to 60 characters, up for 24 hours, seen above the Inbox by the people one follows who follow one back (`User.note`, `noteAt`; `src/lib/social/notes.ts`). A tap on someone's note opens a message to them. Only the latest is kept.

## The local reporter directory

"Reporters here" on a place's page (`/discover/<place>/reporters`, `src/lib/social/directory.ts`): who reported from the place or within 25 km in the last 90 days, the most verified reports first, then the most accurate, then the latest report. Never on the strength of anonymous reports, never someone who chose not to be found by a search, never across a block. How much anyone posts, and how many follow them, play no part.

## Broadcast channels

One to an account (`Channel`; opened at You, "Your channel"; read at `/u/<username>/channel`, open to anyone). Its owner posts updates: words, and a link to a post if they want. Anyone signed in may join or leave, never across a block. Members are told of each update (`CHANNEL_POST`, under "Updates in broadcast channels you joined" in Settings) unless they mute that channel, and react with one of five emoji, counted by emoji and never shown as whose. The channels joined are listed in the Inbox. Nobody but its owner writes in it.

## Communities

Groups for a place or a topic (`Community`, `/communities`, `/c/<slug>`; `src/lib/social/communities.ts`). Anyone signed in may start one (ten at most); its page is open to read. Members post in it from the editor ("Post in"): the post is public as every post is, and on the community's page too, and what is posted in the communities someone joined is in their Following feed. Its starter is its admin: they can take a post out of it (the post stays up, outside it), take a member out, and make another member an admin; the last admin cannot leave while others are in it. A report whose place is still held back is not listed, and does not say its community, until its place is shown: a local community's name would say where it was made.

## Finding friends

You, "Find friends" (`/you/find-friends`, `src/lib/social/find.ts`). Only people who switched on "Let people who have my email address find me" can be found (off unless switched on; a fingerprint of their address is kept only while it is on). The phone's contact picker where there is one (Chrome on Android), or addresses pasted in; the phone sends SHA-256 fingerprints of the addresses, never the addresses, and the server keeps nothing of them. Five searches a day, 500 addresses a search. Inviting friends is the share button on the You screen.

## Not built

Stories tied to an event (an event's page is that live record), live streaming (the owner's decision (a)), and text-message or phone-number matching (a paid service).
