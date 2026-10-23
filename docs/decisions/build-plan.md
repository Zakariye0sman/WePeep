# Prosophic rebuild: plan and progress

The brief, the decisions and the reasoning are in the reviewed plan, [`reviewed-plan.md`](reviewed-plan.md)
(written before the build, and kept as it was). This file tracks where the build is.

## Decisions in force

- A new Next.js app that replaces the Python site. On 3 October 2026 the owner had the old site stopped and its files
  deleted from this PC, to keep only what belongs to the new site. See "The old Python site" below for what is left
  of it and where.
- Scope is the brief: citizen reports, evidence-weighted discussion, the transparent fact-check, plus the old site's News
  page and private messages (the owner asked for both on 2 October 2026). Networks and Ask AI are not being ported.
- Start empty (no import of old accounts or posts yet). The site shows real information and real pictures only: no
  sample posts and no placeholder images anywhere a visitor can see.
- Keep the fonts and the cream-and-emerald pages. Cream for everyone by default; dark is a choice made with the button in the bar. The logo is the owner's new artwork (3 October 2026): a green P that grows like a shoot, outlined in black (`assets/logo-source.png`).
- Local pages are lists by place, with a map. The map's pictures and place look-ups come from OpenStreetMap through this site's own server, so a reader's browser talks to nobody else.
- Face blur: photos in the browser before upload; videos on the server, which deletes the unblurred copy (boxes drawn by hand; found automatically where the browser can).
- Sign-in: Auth.js 5, emailed link, and Google (switched on, 2 October 2026). No passwords.
- The app is this site, installed ([`app-plan.md`](app-plan.md)): no second codebase. App stores come after the site is online. It is mobile first, and for now mobile only: no laptop or tablet layout of the app (3 October 2026).
- The fact-check's provider is a setting. The owner chose Groq (3 October 2026); Anthropic stays supported and runs only if asked for by name (`FACTCHECK_PROVIDER=anthropic`).

## Build order and status

| Step | Status |
| --- | --- |
| Project, data model, database | Done. Prisma 7.10.0, SQLite, first migration applied. |
| Core logic: source independence, claim badges, ranking | Done and unit-tested. |
| 1. Sign-in, username | Done. Emailed link, and Google (keys set; Google accepts them and both return addresses). Browser-tested. |
| Sign in with Apple | Built, not switched on: it appears on the sign-in page once the four Apple settings are given (`docs/features/accounts-and-settings.md`, "Sign in with Apple"), which needs an Apple Developer account (US$99 a year). What the site asks Apple for is checked; a whole sign-in through Apple has not been run. |
| 2. Posts and uploads | Done. Composer, uploads with metadata stripping, face blur in photos (in the browser) and in videos (on the server). |
| The website is look-only | Done (the owner's decision, 4 October 2026). In a browser tab people read; signing in, reporting, replying, messages and settings are in the installed app. The browser tests run as the app, with tests of the website proving it offers nothing to act with. |
| Clips, and the camera | Done. The app opens on Home (on its camera until 14 October 2026); the round button opens the camera, facing the person: a tap takes a picture, a hold records, and a held finger slid away keeps recording until a tap. A clip (a picture, or a video of two minutes at most, a limit the app never shows, with a line about it) is posted in the background and read in a swipe-through feed, `/clips`, which the website shows too. A clip is a post like any other. Beside each clip: like, comments (a panel from the side, where a comment can be written, answered and liked), repost (shown on the reposter's profile and in their followers' Following feed, and nowhere else) and report. The camera shows the whole of its picture, zooms (two fingers, or two buttons), turns round on a double tap, and has a flash and a timer. Browser-tested with a stand-in camera. The owner's first try on a real phone (8 October 2026) found the picture far too close; that is changed, and not yet tried on a phone again. Direct upload to Cloudflare R2 and ads are not built (see "Not done yet"). |
| Feedback | Done. Anyone can send it from `/feedback` (website and app); it is private, read only by an administrator at `/feedback/inbox`, braked against floods, and deleted on a schedule. Browser-tested. |
| Reporting with no connection | Done. A report published with no connection is kept on the device with its files and published, once, when the connection returns; the "You're offline" page has a form to write one, which is finished in the editor (face blur, claims) once online. `/outbox` shows what is waiting. Browser-tested with the network switched off; not yet on a real phone. Sent only while Prosophic is open. |
| Content Credentials (C2PA) | Done. A file's own credentials are checked and shown with the post (what made it, who signed, capture or AI, whether the signature holds), keeping nothing about a person; the published copy is signed as Prosophic's. Signing uses a development certificate here: the live site needs one from an authority on the C2PA trust list. |
| 3. Claims and evidence | Done. Sentences marked as claims, evidence for and against, badges on the sentence. Browser-tested. |
| 4. Ranking in the feeds | Done. Home: Breaking, Most corroborated, Following. Local is its own page (it was a Home tab too, until the owner asked for the repeats to go). The Debate page was closed on 8 October 2026 (see [`closed-features.md`](closed-features.md)). |
| 5. Fact-check pipeline | Done. Run end to end with Groq; Anthropic is supported but has not been run (no key yet). |
| 6. Breakdown panel | Done, with public flags and version history. |
| 7. Discussion under a post | Done. Replies, and challenges to one claim with counter-evidence. (The Debate section itself, with its topics, was closed on 8 October 2026 at the owner's request; replies and comments stay.) |
| 8. Local view | Done. `/local` is a map of the news (8 October 2026, at the owner's request): a bubble for the newest post at each spot, a radius slider to bring it closer or take it further out, and the news from a bubble shown when it is touched. Each place still has its own page, listing what was reported there. |
| Seed data, README, /how-it-works, /rules | Done. Also /flags (public record) and /moderation. |
| Terms of Service, Privacy Policy, Cookie Policy | Done, with a one-time notice about cookies, links at the bottom of every page, agreement recorded at sign-up, account deletion and an hourly tidy-up. Two facts are still to be set before launch (governing state, where the servers are), and a lawyer should read them. |
| Private messages, and sharing | Done. Two-person and group conversations, photos, sharing a news article or a post, a choice of who may write to you, blocking, reporting a message, deleting your own messages. Since 9 October 2026: requests from people you do not follow (accept, decline, block), messages that arrive as they are sent, answering one message in particular, "Seen" and "Active" where both people allow them, muting, deleting a conversation from your own inbox, and searching your conversations. |
| Editing and deleting your own post, notifications, search | Done. An edited post shows its earlier wordings; search covers posts, people and places. Notifications cover replies, likes, reposts, mentions, evidence and challenges, analyses, followers, sign-ins and account changes, and moderators' decisions; each kind but the last two groups can be switched off. |
| Setting up after joining | Done. Five steps: username and Terms, your place (typed, or from the device's position rounded to about a kilometre), how Prosophic works, staying safe, what to follow. Skippable after the first; picked up again if left part-way. Browser-tested. |
| A back arrow on every page but Home | Done. Never takes anyone off the site. |
| Settings | Done. One screen (`/settings`): profile (with a picture) and place, privacy (place, search, who may reply and mention, read receipts, last active), notification choices, who may message you and whom you have blocked, light or dark, signing out (here or everywhere), a copy of your data, and deleting the account. Reached from the account menu, your own profile, and the You screen in the app. |
| The app, stage 1 ([`app-plan.md`](app-plan.md)) | Done: installable (manifest, icons, shortcuts, share to Prosophic), an offline page, "Get the app", an app's own layout when it is opened as the installed app (tabs, top bar with a back arrow, a "You" screen) in place of the website's links and footer. It opens straight on Home (an animated introduction was built and then taken out at the owner's request). Checked in a desktop browser; a real phone needs the site online. Stages 2 to 4 (notifications, Google Play, App Store) not started. |
| Sign-in page | Done. Two columns like the well-known sites, form on the right, real content on the left, policies at the bottom. |
| Brakes on flooding and automation | Done (9 October 2026): limits on how much one account, and before sign-in one connection, may do in a stretch of time; a third as much for an account made today; the same words posted or sent over and over are refused. No CAPTCHA: it would be another company's script (`docs/features/moderation-and-safety.md`). |
| Real information only | The made-up demo data is out of the development database and is now a developer and test tool only (`db:seed` / `db:unseed`). |
| News page (carried over from the Python site) | Done. Three columns by outlet lean, AI reliability with reasons, search, filters, two windows, headlines on Home, "discuss this story". Headlines are added to as newer ones come in and kept for a week, with "Show older headlines" for the earlier ones; the column names carry no count (8 October 2026). Run against the live feeds, GNews and Groq. |

Tests: 449 unit and integration tests in 37 files, and 28 browser tests in 11 files, all passing on 9 October 2026.
On this machine the full unit run can time out a test or two when memory is short (they pass when run again), and the
browser tests are slow: the whole set takes about 12 minutes. The last full browser run found a real fault (a sign-in
that failed when the browser still held the cookie of a session already ended), since fixed.

## Not done yet

- It is online at https://prosophic.com since 4 October 2026, from the owner's own computer through a Cloudflare
  Tunnel (`docs/running/live-site.md`): good for showing it and testing on a phone, not for a public launch. Still to
  come before that: a mail service (so sign-in links are really sent; only Google sign-in works now), the two facts
  the policies lack (governing state, where the servers are), copies of the data kept away from that computer (a copy
  of the database is made on it each day: `docs/running/live-site.md`), and a rented server in place of the
  owner's computer.
- Asked for on 8 October 2026 and not built, each waiting on the owner:
  - **Ads (Google AdMob).** AdMob is for apps built with Android's or Apple's own tools; this app is the website
    installed, where Google's ads are AdSense. Either needs the owner's own Google account and Google's approval of
    the site, and a consent screen for visitors in Europe and the UK. The site's "No ads. No trackers." lines were
    taken out on 10 October 2026, the owner having decided to run ads ("we will be running ads"); the Privacy Policy
    and the Cookie Policy still say what the site does today (no advertising or tracking cookies), and are rewritten
    in the same change that adds the ads.
  - **Sending clips straight to Cloudflare R2.** Needs an R2 bucket and its keys, and a step that strips a file's
    hidden details after it has landed in the bucket (today that happens as the file passes through the server).
- Not carried over from the Python site, and not decided: communities, Ask AI, the other languages, the help pages.
- The app's later stages ([`app-plan.md`](app-plan.md)): Google Play and the App Store (notifications on the phone were built on 15 October
  2026).
- See `docs/running/known-limits.md`: a screen for source groups, and the parts not yet run against a real service (S3
  storage, mail, Anthropic, Postgres).

## The old Python site

It ran on the owner's PC behind a Cloudflare tunnel, and started itself at sign-in. On 3 October 2026, at the owner's
request, it was stopped, its start-up task was removed, and its project folder was emptied.

- **Its code** is in the owner's private GitHub repository `prosophic` (branches `main` and `site-oct-2026`). That copy
  was never complete: an ignore rule meant for the data folder also left out the package `src/prosophic/data` (the
  market-data code, 30 files), which much of the rest imports.
- **Everything that was never on GitHub** is in one zip in the owner's OneDrive Documents folder,
  `Prosophic old site backup 2026-10-03.zip`: that package, the `data` folder (the old site's accounts, posts, settings
  and backups), its settings file with its keys, and its logs. Each file in it was checked against its original
  before anything was deleted. The old site's mail settings are in there too, if the new site is to send its sign-in
  links through the same mailbox.
- **A demo of it** is still online at Render, deployed from the GitHub branch `site-oct-2026`. It was not touched.
- **The Cloudflare tunnel** is a Windows service on the PC and needs an administrator to switch off; it has nothing
  behind it now. prosophic.com's DNS still points at the tunnel in a way no visitor can reach.

## This machine

The PC has 3.7 GB of RAM. TypeScript, the Next.js dev server and a test browser each need several hundred megabytes.
They have fitted together here (the browser tests ran on 2 October 2026), but only just: when memory is short, Node
stops with "heap out of memory" even though its own heap is small, because Windows has no memory left to give. If that
happens, close other programs and run one heavy thing at a time.

## Commands

- `npm run dev` the app at http://localhost:3000 (sign-in links are shown on the page and in `.dev-mail/` when no mail
  server is configured)
- `npm run typecheck`, `npm test` (unit tests), `npm run e2e` (browser tests)
- `npm run db:migrate` after changing `prisma/schema.prisma`
- `npm run db:seed` adds fictional demo data; `npm run worker` runs the background queue as its own process
