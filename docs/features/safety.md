# Safety and source protection

What the owner's spec of 29 October 2026 asked for under "Safety and source protection", as built in batch 5 (B5). The code is in `src/lib/safety/`, `src/lib/posts/anonymous.ts`, `src/lib/posts/hidden.ts` and `src/components/safety/`. Settings opens with Safety, and the You screen has the panic button: two taps from anywhere.

## Posting anonymously

- **"Anonymous source"**: a post can be made anonymously from the editor or the camera; Settings, Safety makes it the default ("Post as Anonymous source unless I choose otherwise"). A reporter's own additions to their anonymous thread are anonymous too.
- **Everyone else sees nobody in particular**: no name, picture or profile, and no author id in what reaches their browser. Everything that reads posts to show them passes its results through `hideWhoAndWhere` (feeds, a post's page, clips, comments, the map, an event's page, the angles, search, a profile, the source chain, a shared post in messages, the verified card). Anything of the author's inside an anonymous post is hidden too: the evidence they attached to their own claims, a public post of theirs it quotes.
- **Left out where it would say whose it is**: their profile (posts, clips, articles, events), their record and accuracy, Following feeds (as a post of someone followed), suggested reporters, an answerer's "Reported it" on an event's page, notifications (a reply, a quote, a mention, an event's followers being told: no actor).
- **Nothing turns on who wrote it**: an anonymous post is never left out of a feed because its author is muted, and a block or a follow between its author and a reader changes nothing it allows (a reply, a quote, a poll, an event, a comment held). A refusal would answer the question "is this person the author?", for anyone who cared to ask. So a block does not stop a reply on an anonymous thread: its author is not told of it, and can remove it. `e2e/security-probe.mjs` tries each of these from outside.
- **The author** sees their own anonymous posts as theirs, marked "Posted as Anonymous source: only you see that it is yours".
- **Moderators** see who posted it in their queue. The composer, Settings and the Privacy Policy say so, and that the law can require it.

## An anonymous post is never exact

An anonymous post says only its town or neighbourhood: an exact spot can name who was there (CLAUDE.md, "Safety on the map"). The editor offers no exact position for one, the server keeps none (`src/lib/posts/create.ts`), the map, a place's small map and an event leave out any kept before 12 November 2026 (migration `20261112200000_anonymous_never_exact` clears them), and `hideWhoAndWhere` takes it out for anyone but the author.

## An exact spot, widened

A reporter may share exactly where a post was. Everyone else sees it only to about 500 metres (the middle of the 500-metre square it is in, without the street's name) until it has been checked, and for good when the check finds it near a shelter, a clinic or a social facility (within 200 metres), or when it is one of three or more of that reporter's posts from within 150 metres of each other in a month: a spot someone keeps posting from is likely where they live or work (`src/lib/places/protect.ts`, the owner's map spec of 8 November 2026, `docs/plans/map.md` step 1). The check runs in the background a moment after the post is made (`post:spot-check`), and posts not yet checked are queued by the hourly tidy-up; a widened spot is never made exact again. The places are OpenStreetMap's, fetched from its Overpass service by area (a tenth of a degree square, about 11 km) when a post is first made in one, and kept 30 days (`ProtectedArea`, `ProtectedPlace`): only the area's edges are sent, never the position. If the service cannot be reached the spot stays widened and the check is tried again. The reporter sees their own spot as they shared it, with a line saying why others do not. Every reader of a spot goes through `shownSpot` and `hideWhoAndWhere` (`src/lib/places/shown-spot.ts`), and whether a post is in a view of the map is decided by the position it is shown at, so asking about a smaller and smaller box tells nothing more (`src/lib/places/map-view.ts`). Tests: `tests/spot-protection.test.ts`, `tests/map-view.test.ts`.

## The place's delay

A reporter can hold back where a post was made: shown at once, 30 minutes, an hour or 3 hours later (`placeShownAt`). Until then, its place and exact position are not said anywhere, and it is on no map, in no place's list, in no Nearby feed, on no event's page, and does not make its place trend. An event started from it gets no place, and an event it is added to does not tell its followers yet. The post itself is up at once.

## Hiding a post

The author can hide a post of their own (from its page, or the panic button does it): it is out of everyone else's sight, kept, and shown again from the post's page or the Hidden tab of their profile. Hidden posts reuse the removal fields with reasons of their own (`HIDDEN`; and `PENDING` and `BY_REPORTER` for comments), so every query that leaves out removed posts leaves them out too, and the public record and moderators' restore leave them alone (`OWN_REASONS`).

## The panic button

Held for a moment (a tap never sets it off). It does what the person chose in Settings, Safety (all on at first): hides their posts of the last 24 hours, tells their emergency contacts (always told, through quiet hours too), signs them out everywhere. On the phone it then signs out every account kept there, clears what the phone keeps of them if they chose that (drafts and clips waiting to be sent, searches, the posts it watched, its saved pages), locks the app if a lock is set, and opens the front page in place of where they were. With no connection, what the phone can do alone is done, and it says what could not be.

**Emergency contacts**: up to 3 people on Prosophic, each told when they are added. A text message to a phone number would need a paid service: the owner's to decide.

## The app lock

It covers the screen; it does not encrypt what is on the phone. Wrong passcodes are counted on the phone, so opening the page again does not start them over: half a minute after five, twice as long after each one more, to a quarter of an hour.

On the phone only: a passcode of 4 to 8 numbers, kept as a salted PBKDF2 fingerprint (150,000 rounds), and, if the person wants, their fingerprint or face, through a passkey the phone makes for the purpose (WebAuthn, checked by the phone; nothing is sent to Prosophic). It locks when the app is opened and after a minute away; a script before the page is drawn marks it locked, so nothing shows until it is unlocked, and it runs again once a page is drawn, because a dead link reaches the phone without it. Five wrong tries wait half a minute. "Forgot it? Sign out of this phone" ends every account on it and takes the lock away. It keeps the app from whoever picks up the phone; the phone's own lock is the stronger one, and Settings says so.

## Comments, restrict and Limits

A comment waits for the reporter's approval (seen only by its writer and the reporter) when the reporter approves every comment first, when its writer is someone they restricted, when their Limits are on and its writer does not follow them, or when it has a word they hold. Never a challenge with evidence. The reporter approves it (whoever it answers is told then) or declines it (deleted; its writer is not told). The reporter can also remove a comment on their post, which then says "Removed by the reporter whose post this is"; never a challenge.

**Restrict** (from a profile): their comments wait, and they cannot start a conversation; they are not told. **Limits**, for a wave of harassment, for 1 to 28 days: comments from people who do not follow the reporter wait, and those people cannot start a conversation.

## Complaints and the right of reply

"Is it about you?" on a post, for anyone with or without an account: shown in it (blur or removal), private details, a false claim about them, or a reply they want shown. Their name and email address are seen by moderators only. A moderator decides it at `/moderation#complaints`: cover the pictures as upsetting, ask the reporter to blur someone (they are told), publish the reply under the post's Context, or take it down under one of the four rules as any take-down. The person reads the outcome at the complaint's own address. At most 5 complaints an hour from one account or connection.

## What a browser may run

Every page goes out with a Content-Security-Policy made for that page (`src/proxy.ts`): a script runs only with the page's own mark, so words someone managed to get onto a page as code would still not run. Pictures, connections and forms are held to this site, plus the map provider in use and, for a sign-in form, Google and Apple. An uploaded file has a stricter one of its own. A commit with `[security]` in its message runs `e2e/security-probe.mjs` on the production build, in a real browser as well.

## Evidence file

From a post's own tools, its reporter downloads one file for legal use (`/post/<id>/evidence`): the post and every earlier wording with when it was replaced, when it was posted and happened, where, each file's fingerprints as it arrived and as published, when it was recorded and with what, how near, what its Content Credentials said, whether Prosophic signed the published copy, what was done to it, its claims and evidence, and the verifiers' decisions. At most 30 a day.

## Sign-ins

**Passkeys** (`Passkey`, `src/lib/accounts/passkeys.ts`, Settings, Safety, and the sign-in page): a passkey signs someone in with their phone's fingerprint, face or PIN, and nothing is typed. Only the public key is kept, and no attestation is asked for, so nothing about the device is learned.

- A passkey only ever joins an account that is signed in; it never makes one. Auth.js's own provider is not used: it is experimental, it lets someone signed out register an address they never proved is theirs, and it answers differently for an address that has an account.
- A passkey stays after "Sign out everywhere", so one can be added only within 30 minutes of signing in, and adding or removing one is always told. Someone holding a phone left signed in cannot give themselves a way back in.
- Each question to a phone works once, for five minutes. A use count that goes backwards is refused, as it means a copy of the key.
- A passkey belongs to the site's address (`AUTH_URL`). If the address ever changed, people would sign in by email and add theirs again.
- `@simplewebauthn/*` is newer than the range Auth.js names for its own unused provider, which is what `overrides` in `package.json` is for.

There are no passwords: each sign-in is a link sent to the person's email, and they are told of every new one. Settings, Safety lists their sign-ins (when each began and was last used, the one in use marked), and any can be ended there, or all of them.

## Feeds, quiet hours and wellbeing

- **Content and feed** (Settings): leave reports nobody has checked yet out of the feeds and clips; choose which tab Home opens on; Calm mode.
- **Quiet hours** (Settings, Notifications): nothing on the phone between two hours of the person's own day, in their phone's time zone. Notifications still wait in the app.
- **Wellbeing** (Settings, on the phone only): a daily limit (a reminder, never a lock), break reminders, and a check-in after 15 minutes of hard news in a day (an upsetting picture covered on the screen, or a serious event's page) offering Calm mode.

## Left for the owner

The legal rights guide (its words need a lawyer), the disguised app icon (the store app), age rules (17+ or teens), text messages to emergency contacts, a check-in timer and live location (both need text messages or a running app), and encrypting originals with keys only the reporter holds (a media lawyer's review first).
