# The news app spec (29 October 2026)

The owner pasted a long specification for Prosophic as a news app ("Implement these new UI features"): trust and
verification first, then the feed, events and the map, capture, safety, profile, settings, social, discovery, ads,
moderation, wellbeing. This page maps every part of it to what exists, what is being built and in which batch, and what
cannot be built without the owner. It is the working list: each batch, when done, says so here.

Keys: **built** (already in Prosophic, perhaps under another name); **B1, B2...** (the batch it is built in);
**owner** (needs the owner's account, money or a decision); **store** (needs the app in the App Store or Google Play,
`docs/decisions/app-plan.md`, stages 3 and 4: a phone's own features a web app cannot reach); **left out** (the spec
itself says not to build it).

## Decided by the spec

- **Music is out** (open decision (c) of 22 October): no sound library, no trending sounds, no scrolling audio label.
- **Left out by the spec:** a separate website or web version; tips, subscriptions, live gifts, payouts, creator funds;
  footage licensing; tax and payouts; shopping and affiliate links; paid verification; beauty filters, AR effects and
  an effects carousel; templates; streaks and engagement bait; a watch-time "For You"; infinite unrelated scroll during
  serious events; large like counts as the sign of importance; ads that look like reports or sit beside tragedies;
  speed effects and heavy editing. (Prosophic has none of these now; none will be added.)
- **Still open:** (a) live video needs a media relay on the owner's account (Cloudflare Realtime or similar: a free
  allowance, then paid), so live streaming waits; (b) end-to-end encrypted chats are not asked for.

## Trust and verification (the core: first)

| Item | Status |
| --- | --- |
| A verification label on every post: Verified, Unverified, Disputed, False | built in B1, from claims' badges and verifiers ([labels and verification](../features/verification.md)) |
| Verifier roles (reviewers, trusted community members, partner newsrooms), a queue, rules for each status | built in B1 (`/verify`; the role is given from the server) |
| Confidence meter (witnesses, angles, verified sources) | built in B1 (angles grow with B3's event pages) |
| "I saw this too" (corroborate) | built in B1 |
| On-scene badge ("Recorded 50 m away", "On scene") | built in B1, for recordings made with the app's camera, when the reporter lets the phone work out the distance |
| Content Credentials | built (C2PA, signed with a development certificate until one is bought: owner) |
| Correction and edit history on each post | built (every earlier wording is kept); corrections marked since B1 |
| Correction notices to people who viewed or shared a post | built in B1: people who shared it are notified; posts only watched are kept on the phone, which compares them with the public list of changes, so the server never keeps who watched what |
| Original source chain | built in B1 (`/post/<id>/source`) |
| Stolen footage detection, crediting the original | built: in B1 for the same file, including a copy downloaded from here; near copies, cut or re-encoded, go to moderators, who decide ([labels and verification](../features/verification.md)) |
| Credit watermark on downloads and shares | built: in B1 for the verified card; a post's first picture or video can be saved with its credit burnt in ([labels and verification](../features/verification.md)), by its reporter, or by others if the reporter allows it |
| Appeal a label | built in B1 (decided by a verifier who did not make the decision) |
| Firsthand / analysis / opinion labels | built in B1 (posts from before say none) |
| AI-generated labels | built (said by the author, or read from Content Credentials) |
| "Context" above comments (community notes, sources) | built in B1 (sources, verdicts, witnesses, where it came from); community notes in B8 |
| "This hasn't been confirmed yet. Share anyway?" | built in B1 (sharing and reposting) |
| Shareable verified cards (status and credit stay attached) | built in B1 (`/post/<id>/card`, also the link's picture) |
| Popularity never changes a status | built, and tested in B1 |

## Feed, viewing and comments

| Item | Status |
| --- | --- |
| Tabs Following / Nearby / Breaking | built in B2 (Most corroborated made way for Nearby; Breaking opens first) |
| Full-screen vertical pager | built (clips) |
| Ranking by accuracy, relevance, recency, track record; chronological in breaking news | built in B2: Breaking is in time order (False left out); Nearby is ranked by label, evidence, distance, recency and the reporter's labelled posts; never likes or watch time |
| Developing stories instead of trending sounds | built in B3 (along the top of Breaking) |
| Calm mode, Listen mode, Reading mode, Daily briefing | built in B2: Calm mode (Settings and Home: no autoplay, upsetting pictures covered, no counts), Listen (the phone's own voice reads the reports), Reading mode on long posts; the daily briefing in B8 |
| Overlay controls; right rail: avatar, corroborate, sources, comments, share, save, a small like | built in B2, with the rail kept on the LEFT, where the owner put it on 22 October 2026 |
| Caption area: name, caption, place, time recorded, status | built (the label under the name since B1) |
| Double-tap to like, tap to pause, long press for options, a thin progress bar | built; a held finger pauses (the owner's choice), the options are under "…" |
| Graphic content covered | built |
| "Developing" pulse, swipe left to the reporter, playback speed, captions | "Developing" built in B2 (the reporter added to it, edited it, or its label changed in the last two hours, within six of posting); a sideways swipe stays the owner's (the feed beside), the reporter is a tap on the rail's picture; speed is built; captions need speech to text (owner) |
| Picture in picture, background audio for live | waits for live (owner) |
| Comment sheet with detents and the video docked above it; share sheet with friends; menus as sheets | built in B2 (two-thirds and full height, the video shrunk above; the people messaged lately on top of the share sheet, and Repost; the menus and the report window are sheets on a phone) |
| Threads of replies, a like on each comment, pinned comments, emoji reactions, reply with footage | built in B2: replies folded under "View N replies", the reporter's pinned comment, quick emoji, answering with footage, and the Context above the comments |
| Comment approval, delete, filters and hidden words for the post's author | B5 |

## Events, map and breaking news

| Item | Status |
| --- | --- |
| Map tab with live pins and clustering | built (Discover is the map tab; the centre button is the camera the owner chose on 23 October 2026); bubbles are one for a place, and posts that would overlap on the screen are one too, coming apart as the map is brought closer (`bubblesAt`, [the map](../features/map.md)) |
| Map replay slider | built in B3 (Discover's map, and every event's, [event pages](../features/event-pages.md)) |
| Event pages with a timeline; "What we know / What we don't"; follow a story; catch-up; "Picked up by" | built in B3 (catch-up is a list of what was added, not an AI summary) |
| Multi-angle viewer synced by time recorded | built in B3 (the app's camera now sends when it recorded; other videos' times are estimated, and say so) |
| Official alerts and official responses | official responses built in B3 (`npm run account:official`); warnings, closed roads, open shelters and earthquakes built 1 November 2026 for the owner's first area, the United States beginning with Minnesota ([official](../features/official.md)) |
| Wiki-style context, event merge and split | built in B3 (background by verifiers, approved by moderators; merge; a report taken out) |
| Assignment board, coverage requests, "Anyone nearby?", ask a witness, "Mark yourself safe" | built in B3 (`/requests`, which since 5 November 2026 also holds "What's happening?"; nobody asked to a serious event) |
| Nearby alerts with a radius | built in B3 (own place, 5, 10 or 25 km) |
| Live Activities and the Dynamic Island | store |
| Hashtag and place pages | built |

## Capture and posting

| Item | Status |
| --- | --- |
| Full-screen camera, big record button with its ring, flip, timer, zoom, flash | built |
| Raw mode (no filters or beauty tools) | built; since B6 the camera says so |
| Time, place and authenticity attached to each recording | built: time, credentials, and (since B1) how far from the place |
| Prompts while recording, audio-only reports | built in B6 (tips one at a time, dismissible; "Sound only") |
| Narrated reports transcribed, automatic captions | owner (speech to text is a paid AI service) |
| Offline recording uploaded later | built |
| Cloud backup while recording | owner: it keeps raw, unblurred footage on the server, which the spec says must be encrypted with keys only the reporter controls, after a media lawyer's review (see "Originals kept encrypted" below), and encryption waits for the owner's answer. The recorder already hands over a piece a second, so the backup can start there |
| Widget, lock-screen shortcut, Action Button | store |
| Upload from the camera roll, labelled "Uploaded, not recorded in app" | built (the label since B1) |
| Video, photo, several at once, text-only | built |
| Trim, combine, text, captions | built (trim before; in B6 takes joined into one video, and captions and labels as a caption track) |
| Location precision per post | built (city by default, exact only when chosen) |
| Face blurring | built |
| Alt text, tags, mentions | built (alt text in the camera and after posting since B6) |
| Collaborative posts, "Respond with footage" | built in B6 (co-authors on both profiles; footage in response joins the event, as its reporter allows) |
| Scheduled posts, drafts, edit after posting with history | built |
| Hide or archive without deleting | built in B5 (Hide, and the profile's Hidden tab) |

## Safety and source protection

| Item | Status |
| --- | --- |
| Anonymous posting, location delay | built in B5 (`docs/features/safety.md`) |
| Metadata removed from public versions | built |
| Originals kept encrypted with keys only the reporter holds | owner (the spec asks for a media lawyer's review first) |
| Panic button (lock, log out, hide recent posts), app lock (passcode; Face ID or fingerprint through passkeys) | built in B5 (the lock is on the phone only) |
| Emergency contacts alerted, check-in timer, live location to trusted contacts | built for contacts on Prosophic (B5; the timer in B8, `docs/features/community.md`); text messages and live location need a paid service or the store app (owner) |
| Disguised app icon | store |
| Evidence export (original, time, place, credentials, change record) | built in B5 (the original's fingerprint; Prosophic keeps only the published copy) |
| Legal rights guide, defamation and privacy complaint flow, removal and right of reply | complaints and the right of reply built in B5; the guide's wording needs a lawyer (owner) |
| Two-factor sign-in, passkeys, login alerts, active sessions | login alerts were built; sign-ins listed and ended one by one in B5 (there are no passwords: each sign-in is an emailed link); passkeys to sign in built, with the phone's fingerprint, face or PIN (`docs/features/safety.md`); no second step on top of an emailed link |
| Limits during harassment, restrict, block, mute | built (block, mute, brakes; restrict and Limits in B5) |
| 17+ or teens with stricter defaults and supervision | teens, the owner decided on 1 November 2026: built ([teens](../features/teens.md)), with what needs a lawyer listed there |
| Screen time limits, break reminders, distressing-news breaks | built in B5 (on the phone only) |

## Social, messaging, stories, live

| Item | Status |
| --- | --- |
| Messages and groups with video, voice notes, reactions; requests; disappearing messages | built |
| Broadcast channels | built in B7 (`docs/features/social.md`) |
| Follow, repost (with the warning), mentions, tags | built (the warning since B1) |
| Close friends, communities, find friends, suggested accounts, local reporter directory | built in B7 (find friends by a fingerprint of an email address, among people who opted in; phone numbers need a paid service) |
| Stories for live updates of an event, rings, progress, tap and hold | built (rings, progress, tap and hold); stories tied to an event not built: an event page is that live record |
| Viewer list, replies, reactions, polls and questions, highlights | replies and likes built; polls, questions and highlights in B7; a viewer list waits for the owner (their 22 October decision: "numbers, never who") |
| Live streaming (location labels, recording, comments, guests, moderators, schedules, replays) | owner (decision (a)) |

## Discovery, profile, settings

| Item | Status |
| --- | --- |
| Recommendations on accuracy, relevance, recency, place, track record | built in part; B2 |
| Search across people, reports, events, tags, places; history; suggestions | built (events in search in B8; suggestions are what is being reported now) |
| Watch history, "Not interested", reset, topics, keyword filters, hide unverified | built in part (muted words, topics; hide unverified and the tab Home opens on in B5; watch history on the phone and Not interested in B8) |
| Profile header with reporter type, stats (reports, followers, accuracy, corroborations), trust card, badges, levels | built in B4 (accuracy is of checked reports; badges for verified reports, witnesses and corrections; levels wait for something to unlock: live is the owner's decision (a), licensing is left out) |
| Profile tabs (reports, articles, live, events, corroborated, highlights, saved), grid with status | built in B4: Posts, Clips, Articles, Events, Reposts, and Corroborated for its owner alone (who witnessed what is not put on show); saved is its own page; highlights a row of their own since B7; live waits |
| Pinned posts, saved folders | built |
| Analytics dashboard, team accounts for outlets | dashboard built in B4 (`/you/dashboard`: accuracy, corroborations, corrections); team accounts built ([accounts and settings](../features/accounts-and-settings.md)): editors and reporters, each from their own account |
| Settings as sections with a search, Safety near the top, two taps to the key safety options | built in B5 (Safety first; the panic button on the You screen) |

## Ads, moderation, onboarding, technical

| Item | Status |
| --- | --- |
| Ads with all of the spec's rules | owner (an ad network account; the rules are written down for when there is one) |
| AI and human review, report flows, bot brakes | built |
| Coordinated campaigns, account age before Breaking, transparency reports, media literacy tips | built in B8 (`docs/features/integrity.md`); requests from authorities are not counted yet: owner, with a lawyer |
| Onboarding: sign-up (Apple, Google, email), place, topics | built; B4 added "Staying safe" and "How labels work"; the age check is in the first step ([teens](../features/teens.md)) |
| Phone number sign-in or checks | owner (text messages cost money) |
| Preloading, adaptive streaming, resumable uploads, low-bandwidth mode | less data built in B8; uploads resume from the part that was lost (`docs/features/integrity.md`); adaptive streaming is not built (too heavy for this server) |
| Translation of posts | built, comments too (B8) |
| Deep links to the store | store |
| Status colours everywhere: green verified, amber unverified, grey disputed, red breaking | built in B1 (the claims' badges follow them; tested for contrast) |

## Wellbeing and community (the spec's last part)

Built in B8 (`docs/features/community.md`): "What's happening?" questions, watching a place, reporter training, weekly
impact recap, featured reporters, thank-you reactions, rethink and read-before-sharing prompts, slow mode, reactions that
fit the moment, helpful votes on comments, respect reminders, memorial mode, support resources, a welcome for first
reporters, good news, and "what happened next". Calm-mode check-ins came in B5.

Travel mode is built only as far as watching a place: alerts come from the places someone chose, never from where they
are, as the Privacy Policy says.

Map layers are built for closures and warnings, and local essentials as far as open shelters ([official](../features/official.md)).

Still with the owner: outages (no free national feed), the other local essentials (who may be listed, and from where),
and the app in other languages, which they decided on 1 November 2026 waits until the wording settles.
