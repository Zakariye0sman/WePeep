# Event pages, the map replay and the angles

Every report of one incident on one page, with what is known and not yet, the people who were there, and the map and the videos of it on one clock. The owner asked for it in the spec of 29 October 2026 ("Events, map and breaking news"); the multi-angle viewer and the map replay slider are two of the five things it said "would stand out most". Code in `src/lib/events/`; the page is `/events/<id>`.

(An "event" here is an incident: `Incident` in the database. A post's own event, a time and place people say they are going to, is `Event`: `docs/features/posts.md`.)

## An event and its reports

- **Starting one.** From a report's Context (`startEvent`), by its reporter or a verifier: the report is its first; its place, and its exact spot when the reporter shared one, are where it is. Whoever starts it follows it.
- **Adding reports.** From a report's Context, by its reporter or a verifier (`addToEvent`), choosing among the events of the last week, those of the report's place first; or "Add your report" on the event's page, which opens the editor with the event chosen (`/new?incident=<id>`). Followers are told, at most once an hour (`EVENT_UPDATE`).
- **Taking one out**, by its reporter or a verifier (`takeOutOfEvent`), when it was not of this incident. **Merging** two events that are one (`mergeEvents`, a verifier or moderator): every report, note, question, request, follower and safe mark goes to the other, and the merged page leads there for good.
- **Serious** (a verifier or moderator: `setSerious`): people may be hurt or in danger. The page says so in red, offers "Mark yourself safe", and nobody is asked to go there: "Anyone nearby?" is closed and its open requests with it.

## The page, from the top

- What it is and where, how many reports, when something was last added, how many follow it; Follow, Add your report, Share.
- **Since you last checked** (`catchUp`), for a follower: the reports added since they last opened it, the notes, and verifiers' decisions on its reports. Opening the page counts as seeing them. It is a plain list, not a summary written by AI.
- **What we know / What we don't**: short notes, with a link to a source if there is one, by verifiers, moderators and whoever started it, shown at once; taken off (kept for the record) when no longer so or when an open question is answered. A known fact tells the followers.
- **Its map**, opened in replay (below).
- **The angles**, when it has two videos or more (below).
- **Official responses**: posts on it by official accounts (`User.officialAs`, given from the server: `npm run account:official -- <username> "Kelby Fire Service"`), above the reports. Their posts say "Official: …" everywhere. Official alerts from agencies' own feeds need the owner to choose which feeds: not built.
- **Every report, newest first.**
- **Picked up by**: the news outlets its reports, and the evidence on them, link to.
- **Background** ("Wiki-style event context added by trusted contributors and reviewed by moderators"): added by verifiers, shown once a moderator approves it.
- **Ask a witness**: questions anyone signed in may ask (ten an hour at most), answered in public only by people who were there: who reported it, or said "I saw this too" on one of its reports. Each answer says which ("Reported it", "Saw it", "Saw it, on scene"). The asker is told.
- **Are you safe?** (serious events only): "Mark yourself safe". The people who follow them see it on the page; those they follow back (friends) are told (`MARKED_SAFE`).
- **Anyone nearby?** (not on a serious event): a request for it to be covered goes on the Ask nearby page (`/requests#coverage`, the board until 5 November 2026) and to the people whose place is within 25 km who asked to be told (Settings, at most 100); never from an account younger than a day, five open at a time. Others offer "I can cover this"; the requester is told. Every request says not to go towards danger.
- Verifiers and moderators keep it in order at the foot: serious or not, and merging.

## Home

Breaking opens with **Developing stories**: the events something was added to in the last six hours, the latest first (never by how many looked).

## The map replay

On Discover's map, and opened by itself on an event's (`src/components/maps/news-map.tsx`): Replay runs the time chosen (24 hours, Week, Month or All) from its start, the map holding only what had been posted by the moment it is at, in about fifteen seconds; the slider drags it anywhere, with its date and time beside it. Play stays still for anyone whose device asks for less motion. Done goes back to the map as it was.

## The angles

"Watch the angles together" on the event page (`/events/<id>#angles`) (`src/components/events/angle-viewer.tsx`, `src/lib/events/angles.ts`): every video of an event on one clock. A video starts at the time it was recorded: as the app's camera said (it now sends when it finished recording, and the site takes the length off: `MediaAsset.capturedAt`, believed only within the last two days), or else, for a video chosen from a phone, when its reporter said it happened, or when it was posted, less its length, which it says is estimated. A swipe, the arrows or a bar below goes to another angle at the same moment, or to its nearest end with a line saying the angle had not started or had ended. The bars show when each was recording, with the moment as a red line; a tap on one goes there.

## Nearby alerts with a radius

Settings, Notifications: told of reports from one's place alone, or within 5, 10 or 25 km of it (`User.nearbyRadiusKm`, measured between the places' points on the map; three a day at most, as before); and, separately, "Anyone nearby?" (`User.coverageAlerts`).

## Not built here

Stories tied to an event (stories are still a person's own), map clusters by distance (the bubbles are by place), official alerts from agencies' feeds (the owner's to choose), Live Activities (the store app), and a catch-up summary written by AI.
