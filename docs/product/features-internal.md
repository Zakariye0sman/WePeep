# WePeep: every feature, with its status (internal)

As of 13 November 2026 (the map, safety and accounts; the rest as of 8 November). Each feature appears once. Tags:
**[Working]** built and working in the app (which is not yet public: see Status) ·
**[Needs setup]** built, switched off until something is supplied ·
**[Planned]** agreed or proposed, not built.

---

## STATUS: where things stand

- **The app is not public.** prosophic.com shows a coming-soon page; the app runs on the owner's PC
  (`npm run app:preview`, or the live build with `npm run live:up`). Launch blockers: `docs/launch/mobile-launch.md`.
- **The name and the address:** the app is called WePeep; its address is still prosophic.com, the project's earlier
  name. Before launch the owner decides between a WePeep domain or saying on the site how the two relate. (Passkeys
  belong to the address, so it should not change after launch.)
- **Sign-in by email needs a mail server**, which the live settings do not have yet. Until there is one, only the
  development sign-in works. [Needs setup]
- **Database:** Supabase is reachable; moving to it waits on the owner running `npm run db:supabase -- move`. [Needs setup]
- **Built but not switched on:** Sign in with Apple (Apple's keys) · trust-list C2PA signing (a bought certificate)
  · briefing by email (a mail server) · publishing authority-request counts (a lawyer's clearance) · a custom Mapbox
  Studio style (the owner's style).
- **Admin portal** (owner only, on the PC): overview, flags, taking posts down or putting them back, people (roles,
  check marks, deleting), feedback, requests from authorities. [Working]

---

## THE APP

- Installs on a phone as an app (the website installed); the website is for looking around, acting is in the app. [Working]
- Native store apps for iOS and Android. [Planned]
- Five icon tabs: Home, Discover, camera, Inbox, You. [Working]
- Opening animation: the logo, then "WePeep" (typed "WePeo" with the logo as its last letter). [Working]
- Light and dark; touch feedback and vibration (switchable); screens that slide; loading placeholders. [Working]
- Swipe from the left edge to go back (iPhone); pull to refresh; each tab remembers its place; Undo for 5 seconds. [Working]

## ACCOUNTS

- Sign in with an emailed link (no passwords); told of every new sign-in. [Needs setup: mail server]
- Passkeys (fingerprint, face or PIN). [Working]
- Sign in with Apple. [Needs setup]
- Setup in 3 steps: name and terms, your place, what you watch. [Working]
- Up to 5 accounts on one phone. [Working]
- See and end sign-ins; pause, download your data, delete your account. [Working]
- Pseudonyms allowed; email never shown. [Working]
- **Ages:** under 13 are turned away; 13 to 16 get a teen account (below); 17 and over get an ordinary account. [Working]

## HOME AND FEEDS

- Following and Breaking, a swipe apart; Developing stories on Breaking; newsroom stories among the posts. [Working]
- **How things are ordered:** Home's feeds by each post's evidence score, which reads no likes, views or shares.
  Clips (For you, Following, genres) are newest first. Comments are oldest first by default; the reader can choose
  Newest, or Top, which orders comments by likes and replies (it changes no post's reach). [Working]
- Endless scroll; daily media-literacy tip; Listen (reads reports aloud); Good news; "Why am I seeing this?"; Not interested. [Working]
- New accounts kept out of Breaking for their first day. [Working]

## WRITING A POST

- Kinds: report, local issue, analysis, opinion, lost pet, pet found, missing person (official accounts only). [Working]
- Several files at once; threads; 5-second Undo; drafts on the phone; scheduled posts; polls; gatherings; quote posts; up to 3 co-authors. [Working]
- Hashtags and @mention suggestions; picture descriptions (alt text); "Made with AI" tick; link previews; sound-only reports (10 min). [Working]
- A moment's pause before a reply that looks hurtful. [Working]

## A POST

- Says what and where ("Footage from Mill Street"); all its pictures on the card; full-screen zoom; double tap to like. [Working]
- One video plays at a time; speed and picture-in-picture; reading time, reading progress and Reading mode. [Working]
- Public edit history; "Corrected" with a note, and everyone who saw it is told. [Working]
- Delete, hide, pin up to 3, Insights (numbers only), saved posts with folders, a private Liked list. [Working]
- Share: copy link, send in a message, other apps, embed code; save a copy with a credit strip. [Working]
- "Share anyway?" before passing on an unconfirmed post. [Working]
- Upsetting pictures covered until tapped. [Working]
- Translate a post, a comment or a message (AI). [Working]
- "Filmed 2:14 pm · Sent 6:40 pm" on camera recordings posted later. [Working]
- Slow mode; mute one post's notifications; lost-pet and missing-person appeals; mark a local issue fixed. [Working]
- How a post spread; evidence file for legal use; "Is it about you?" complaints and right of reply. [Working]

## LABELS, EVIDENCE AND VERIFICATION

- Labels Verified, Unverified, Disputed, False (and Opinion), by shape and colour. [Working]
- Claims with evidence and 5 badges; independent sources counted once. [Working]
- AI Breakdown of each claim, every version kept, "This breakdown is wrong". [Working]
- Verifiers, their queue, decisions with sources; appeals to a different verifier. [Working]
- Support bar; "I saw this too"; On scene vs Uploaded; First posted by; near-copy fingerprints. [Working]
- Community notes; moderator context; check marks, About this account, proving a website. [Working]
- Content Credentials (C2PA): read and shown; published copies signed. [Working, with a development certificate]
- Proof at capture: the camera's fingerprint and time, kept with the take. [Working]
- Native capture with on-phone signing, attestation and a CR pin. [Planned: `docs/launch/mobile-launch.md`]

## CLIPS AND THE CAMERA

- Full-screen clips: For you, Following and 10 genre feeds; side buttons; comments sheet; clear mode. [Working]
- Respond with footage; automatic captions (Groq) and reporters' own captions. [Working]
- Camera: tap for a photo, hold to record; flip; raw (no filters); several takes; timer; sound only; tips. [Working]
- Captions and labels on video; trim and mute; photo editor (text, drawing, 6 filters). [Working]
- Face blur in photos and videos before publishing. [Working]

## SAFETY AND SOURCE PROTECTION

- Location and device details removed from every file. [Working]
- Anonymous posts (moderators can still see who; the law can require it). [Working]
- The place's delay: at once, 30 minutes, 1 hour or 3 hours. [Working]
- **Panic button** (hold): hides the last 24 hours of posts, tells emergency contacts, signs out everywhere, locks the
  app, and, if chosen, clears WePeep's own data from the phone. It cannot wipe anything outside WePeep. [Working]
- Up to 3 emergency contacts; check-in timer. [Working]
- App lock (passcode, fingerprint or face). [Working]
- Approve comments first, hold words, restrict, Limits; block and mute. [Working]
- **IP addresses:** WePeep's own code keeps none (rate limits use an hour-long key in memory). The hosting provider,
  Cloudflare and any error tracker may keep their own logs: check each before launch, and until then say "WePeep
  does not keep" rather than "nobody keeps". [Working; wording to check]

## DISCOVER (THE MAP)

- Mapbox only, light or dark (no map offline; OpenStreetMap's map is shown or linked nowhere). [Working]
- What each zoom shows: a region, the heat with events and warnings; a city, groups with counts; a neighbourhood,
  each report, local issue, appeal and request area; a street, gatherings too. [Working]
- Marks sized by evidence and faded by age; pins for local issues (amber, green once fixed), appeals and gatherings;
  "On scene" ticks; events with their time and count, ringed while developing. [Working]
- Official warnings drawn as hatched areas (red only when serious), closed roads as grey lines. [Working]
- The list under the map (dragged up), places you watch with their reach ringed, the last view kept offline; search,
  1 hour to All, Filters, Replay, event mode with its timeline, 3D, long press to report or ask. [Working]
- Not built: camera-angle cones (no phone records its direction yet); Figtree place names (the owner's Studio style).

## PLACES, EVENTS AND OFFICIAL INFORMATION

- Place pages, watching places, "What's happening?", "Anyone nearby?", reporters near you. [Working]
- Event pages: what we know and don't, ask a witness, mark yourself safe, angles together, memorial mode. [Working]
- Weather warnings and road closures (Minnesota first). [Working]

## NEWSROOM REPORTS

- Headlines from GNews and outlets' feeds; who else is reporting it. [Working]
- **Outlet lean** (Left to Right): WePeep's own hand-kept table in `src/lib/news/lean.ts`, compiled from published
  media-bias ratings. Before launch: say on the site how it is compiled, offer outlets a way to ask for a review, and
  check that compiling it from others' published ratings is allowed. "Unbiased" for the middle should be "Center".
  [Working; wording and sourcing to settle]
- **Reliability score** (0 to 100) by WePeep's AI, with its reasons shown. [Working]
- **"Blindspot"** (only one side covering a story): to be renamed, as Ground News uses that name. Proposed: "One side
  only". [Working; rename waiting for the owner]

## SEARCH, PROFILES AND SOCIAL

- Search people, posts, places, events; suggestions; from:@name; hashtags; saved searches with alerts. [Working]
- Profiles: cover, picture, pronouns, links, numbers with accuracy, About this account, Followed by, similar accounts, QR code. [Working]
- Follow people, places, tags, events; reposts; lists with Follow all; communities; notes above the Inbox; find friends by email. [Working]

## MESSAGES AND NOTIFICATIONS

- One-to-one and groups of 20; photos, video, voice, documents, places, polls. [Working]
- Replies, reactions, editing, disappearing messages, typing, seen, requests, pin, archive, forward, mark unread. [Working]
- 19 kinds of notification, grouped; push and the badge; quiet hours; daily briefing in the app; weekly recap. [Working; push untested on a real phone]

## OFFLINE

- The outbox: posts, files, likes, follows, comments and messages wait on the phone and are sent later. [Working]
- Connection bar; resumable uploads; nothing posted twice; saved posts readable offline; less data when slow. [Working]

## WELLBEING AND ACCESS

- Calm mode; hidden counts; daily limit and breaks; autoplay off; 4 text sizes; captions; less motion. [Working]
- English and Spanish (Settings, Home, a post, the composer, messages, clips and more; not yet Help, policies, push,
  wellbeing pop-ups or server errors). [Working, partial]

## TEENS (13 TO 16)

- Stricter settings, a parent's agreement by code, time limits; the parent sees minutes and limits only. [Working]

## NEWSROOMS

- Team accounts with editors and reporters; a desk; a team log. [Working]
- **Tip line:** WePeep keeps nothing about who sent a tip. The host's and Cloudflare's logs are outside WePeep's code:
  check them before launch, and keep the form's warning that it is not end-to-end encrypted. [Working; wording to check]
- Embeds; feeds for reader apps. [Working]

## ADDED 13 NOVEMBER 2026

- Intimate images down within 48 hours of the request; copyright notices, counter-notices and repeat infringers;
  child abuse material kept a year out of reach and waiting to be reported at NCMEC's CyberTipline. [Working; NCMEC
  and DMCA agent registration are the owner's]
- The 988 help line in search and the composer; error alerts to administrators. [Working]
- Cloudflare Turnstile on sign-in; a verified person by phone (Twilio). [Needs setup: keys]
- Changing one's @handle (once a month); "Lives here" by choice; one "Something wrong?" on a post. [Working]
- Discover's separate list, new place communities and new community notes retired; asking about an event is one form.
- Live video, calls, end-to-end encrypted messages. [Planned: docs/plans/live-calls-encryption.md, waiting on the owner]

## MODERATION AND TRANSPARENCY

- **Removal reasons:** today illegal content, doxxing, credible threats and spam, and no viewpoint is ever a reason.
  Before launch they must also cover child sexual abuse material (with the legal duty to report it), intimate images
  shared without consent, and copyright. The wording should say "removals only for stated reasons, never for a
  viewpoint", not "only four". [Working; to grow]
- Reports and the moderator queue; flood limits; coordinated-posting checks; transparency report and public record;
  requests from authorities (counted, private until cleared); private feedback form. [Working]

## TAKEN OUT ON PURPOSE

Google Maps, Stories, broadcast channels, the Debate section, thanks and "helpful" votes on comments, the separate
News page, the Most corroborated and Nearby tabs, the "Watch this place" button (now the bell).
