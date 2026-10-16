# Prosophic

A place to report what you saw and to argue about what is true. Three things hold it together:

1. **Citizen journalism.** Anyone can post a report, footage or a local issue, tagged to a town or neighbourhood, with the time it was posted and the time it happened.
2. **Discussion weighted by evidence.** A post is made of claims. Each claim carries its evidence and one of five badges. Reach comes from the evidence behind a post's claims and never from likes, replies, shares or views.
3. **A fact-check that shows its work.** Every claim has a Breakdown: the rating and why, how many sources are truly independent, what each piece of evidence does and does not show, where the claim came from, how its wording is framed, what would change the rating, and which AI model wrote it.

These are one app with one data model: footage from a citizen's report can be cited as evidence for a claim in another post, and every claim, wherever it was made, gets the same badge and the same Breakdown.

Beside them is the **News** page: what the newsrooms are reporting, in three columns by the lean of the outlet, each report with a reliability score and the reasons for it. A story there can be sent to someone in a private message; a link shared into the app from another one can be reported on and cited as evidence.

## Run it

Requirements: Node.js 20.9 or newer (built and tested on Node 24).

```bash
npm install
cp .env.example .env        # then set AUTH_SECRET: npx auth secret
npm run db:migrate          # creates the SQLite database (dev.db)
npm run dev                 # http://localhost:3000
```

**Signing in during development.** With no mail server configured, the sign-in link is shown on the "Check your email" page (and written to `.dev-mail/`) instead of being sent. Any address works; a new address makes a new account. To make an account a moderator or an administrator: `npm run account:role -- <username or email> MODERATOR` (or `ADMIN`).

**Real information only.** The site shows what real people posted and what real newsrooms published, and nothing else: no sample posts, no placeholder pictures. It starts empty. There is made-up data for developers and tests (`npm run db:seed`, taken out again with `npm run db:unseed`): invented towns, people and outlets, every address ending in `.example`. It refuses to load in production and must never be loaded into a database people visit.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | The app at http://localhost:3000. |
| `npm run build` then `npm start` | The production build. |
| `npm run typecheck` | TypeScript, after generating route types. |
| `npm test` | Unit and integration tests (Vitest). Each file builds its own temporary database; nothing outside the machine is called. |
| `npm run e2e` | Browser tests (Playwright, using the Edge already installed, headless and muted) against the app on port 3100 with its own throwaway database and build folder, so they can run while `npm run dev` is running. |
| `npm run db:migrate` | Apply schema changes in development. |
| `npm run db:seed`, `npm run db:unseed` | For developers and tests only: add made-up data, and take it out again. Never on a site people visit. |
| `npm run worker` | The background worker as its own process (see "Background work"). |
| `npm run account:delete -- <username or email>` | For whoever runs the site: delete an account that was asked for by email. Shows what would go; add `--yes` to do it. |

## Content Credentials (C2PA)

C2PA is the open standard for saying where a picture or a video came from: a camera, a phone or a program signs the file it makes, and the signature breaks if the file is changed. Prosophic uses the standard's open-source library (`@contentauth/c2pa-node`), in `src/lib/media/provenance.ts`, either side of the step that strips metadata.

- **Reading.** Before an upload is rewritten, its own credentials are read and checked. A short record is stored on the upload (`MediaAsset.provenance`) and shown under the picture on the post's page: whether the signature holds (`trusted`, `valid` or `invalid`), what made the file, the company that signed it, whether it says it is a capture or made with AI, and the kinds of edit it records. A file made with AI is labelled; so is one whose credentials do not hold. Most files carry none, and nothing is said about those.
- **Nothing about a person is kept.** Credentials can hold a name, a position, a serial number, a small copy of the picture. None of it is stored, and the credentials themselves go with the rest of the file's metadata.
- **Signing.** The published copy is signed as Prosophic's (`MediaAsset.signedBySite`): rewritten, metadata removed, faces blurred if they were, published, with the short record of the original's credentials (`com.prosophic.source`). A video waiting for its faces to be blurred is signed once they are. It adds about 4 KB to a file.
- **Signing needs a certificate.** `npm run c2pa:cert` makes one for development in `.c2pa/` (never committed). Files signed with it check as unchanged, but a checker such as contentcredentials.org/verify will call the signer unrecognised: for the live site, buy a certificate from an authority on the C2PA trust list and set `C2PA_SIGN_CERT` and `C2PA_SIGN_KEY`. Without them files are published unsigned and everything else works.
- **Recognised signers.** With `C2PA_TRUST_ANCHORS` (the C2PA trust list's authorities), a camera's credentials are shown as from "a signer Prosophic recognises". Without it they are shown as genuine but unchecked, and the page says so.
- **The server fetches nothing a file points to** (no remote manifests, no certificate-status look-ups): an upload cannot make it call an address of the uploader's choosing.
- **Never in the way of an upload.** A file that cannot be signed is published unsigned; on a server the library was not built for, uploads carry on without credentials.
- Photos (JPEG, PNG, WebP, GIF, AVIF) and MP4 video. Not WebM or PDF, which the standard does not cover here.

## The Debate section is closed

The owner closed it on 8 October 2026 ("remove the debate feature on the site and the app"). What that means in the code:

- **Gone:** the `/debate` page (an old link goes Home), "Debate" in the website's menu and the app's tabs (Clips has its tab), the fourth kind of post in the editor, topics (choosing one, following one, finding one in search, being offered one when setting up an account), the "Debate" filter on a place's page, and "Discuss this story" on the News page.
- **Refused:** a new post of its own cannot be of that kind (`src/lib/posts/input.ts`): a post is a report, footage or a local issue.
- **Kept:** replies, comments and challenges to a claim, which are the discussion under a post and were never the section. A reply is still stored under the old kind's name (`REPLY_TYPE = "DEBATE"`), so nothing in the database changed. The few posts made in the section while it was open are still on their authors' profiles, in search and in Following, labelled "Discussion". The `Topic` table and `Follow.topicId` are still in the data model, unused; nothing was deleted from anyone's account.

## How a post is worded on a card

- **What it is, from what it holds** (`postKind` in `src/lib/format.ts`): "Clip", "Picture", "Document" or "Footage" by its first file, "Report", "Local issue", "Reply". It is joined to its place as people say it: "Footage from Mill Street", "Local issue in Mill Street" (`placeWord`). It used to be a bare "Footage" followed by the place's name.
- **All of its pictures and videos are on the card** (`src/components/media-carousel.tsx`; the owner, 15 October 2026): one at a time, a swipe apart, in the first one's shape (kept between 4:5 and 1.91:1), with dots and "1/3" saying how many and which, and arrows for a mouse. It used to show the first picture alone, as a small square beside the headline. A video is on the card itself, whole, with its controls (it used to be a square that only said "Video"); only its first moments are fetched until it plays.
- **A tap on a picture opens it full screen** (`src/components/photo-viewer.tsx`, on cards, on a post's page through `src/components/viewable-picture.tsx`, and on a picture clip): the whole picture on black; two fingers spread to bring it closer, up to four times, about the point between them; one finger then moves it; two taps go in, to where they were, and out; the post's other pictures a swipe to the side away; a swipe down, the cross or Escape closes it. On a computer the wheel zooms and the arrows go from picture to picture.
- **Two taps on a picture like the post** (in the app), with a white heart bursting where they were (`src/components/taps.ts` tells one tap from two, and both from a hold or a swipe; `src/components/heart-burst.tsx`). Two taps only ever like (`toggleLike(…, true)`, `{"liked": true}` to `/api/posts/[id]/like`): a post liked already stays liked. The Like button still switches it.
- **Share** (`src/components/share-button.tsx`), on every card, a post's page, a clip, a profile, a place and a news story: one small window with "Copy link", "Send in a message" (the app's: it opens the new message with the thing on it, as "Send to someone" used to) and "Share to another app" where the phone has a share sheet. The link is always this site's page for the thing; a news story's opens the News page on it (`/news?topic=…&read=…`). Every such page says what a link to it is, for the other app's preview (`src/lib/share.ts`, Open Graph and X's tags): a post's headline, text and first picture (the small one, `/media/[id]/small`), a person's name, bio and picture, a place's name, a news story's title, summary and picture; the app's icon otherwise.
- **It plays by itself, as in the feeds people know** (`src/components/feed-videos.tsx`, on Home, a place's page, a profile and what a search found). The video in front of the reader (at least six tenths of it on the screen, `src/lib/feed.ts`) plays, without sound until they turn it on; the others wait, so one plays at a time. The space bar pauses it and plays it again; the down and up arrows go to the next video and the one before, and scroll the page as they always did when there is none that way. One the reader stops stays stopped until they have moved on to another. Nothing plays by itself on a device that asks for less motion.

## Clips, and the camera

A clip is a picture or a short video of something happening where people live, with a line saying what it shows. It is the app's quickest way of reporting, and its feed is read like the short-video feeds people know: one clip to a screen, the next a swipe away.

- **The camera is the app's round button** (`/capture`, `src/components/capture.tsx`, and the "Report" shortcut). The app itself opens on Home (the manifest's `start_url`; the owner, 14 October 2026: "it shouldnt be camera first"). Someone not signed in sees the camera too, and its button and "Upload" ask them to sign in first, then bring them back.
- **The button** (the owner, 14 October 2026; the numbers are in `src/lib/camera.ts`): a tap takes a picture (the screen flashes white); a hold (longer than 0.3 seconds) records, and letting go ends it; a finger that moves off while holding (40 pixels, any way: a lock rises above the button to show where) leaves it recording by itself, and the next tap ends it. On a keyboard, Enter or the space bar: pressed, a picture; held, a recording that goes on until the key is pressed again. A hold let go of within a second keeps the picture taken as the button went down. While it records, a clock at the top counts up from 0:00. **The flash** (the button beside "switch camera", off as the camera opens; the owner, 14 October 2026): on the camera that looks away, its own light, where it has one and the browser lets a page use it (Chrome on Android, mostly), for the moment of a picture (lit 0.4 seconds first, so the camera sees by it) and all the while it records, also switched on or off mid-recording; on the camera facing the person, which has no light, the screen itself lit white for the moment of a picture. No light to use, no button. With the flash off, a picture is marked by a quick dark blink instead of the white flash. How long a clip may be is never shown or said in the app: two minutes (`CLIP_MAX_SECONDS`), where the recording simply ends. Then: what it shows (required, 300 characters), where (the person's own place is filled in), optionally "Blur faces first" (for a picture, the photo tool: only the blurred copy leaves the phone; for a video, the editor's step), and Post. "Upload" takes a picture or a video already on the phone instead (a video longer than two minutes is "too long for a clip", without the number), and a written report is one tap away.
- **The timer** (the button with the clock, beside the flash; the owner, 15 October 2026, from the list of what other apps have): off, 3 or 10 seconds. With it on, a tap counts down in large numbers over the picture, felt in the hand each second, and then takes the picture of that moment (with the flash, if it is on); a tap while it counts stops it. A hold still records at once.
- **Looking it over, before it is posted**: over the picture, **Edit** (a picture only) and **Save to phone** (a picture or a clip: on an iPhone the share sheet, where "Save Image" or "Save Video" is; elsewhere a download, said in a line at the foot); and beside Retake and Post, **Draft**: kept on this phone in the outbox (`kind: "draft"`, `draft.clip`), listed under "On this device" ("Kept from the camera"), and opened again in the camera, as it was left (`/capture?draft=<id>`, `editHref`); posted from there, the post takes the draft's place. The camera is not switched on while a draft asked for is being looked for.
- **Editing a picture** (`src/components/picture-editor.tsx`, `src/lib/picture-edits.ts`): words ("Aa": typed, then dragged where they belong; tapped to change their words or colour, or to remove them; in the site's type, in a box so they can be read on any picture; ten at most), drawing (the pen: six colours, thin or thick; sixty lines at most) and six filters (None, Vivid, Warm, Cool, Mono, Fade), with Undo. A filter is a colour matrix: the editor shows it with an SVG filter and the picture is made by applying the same matrix to its pixels (`applyFilter`), so what is seen is what is posted. The picture is made on the phone at its own size (at most 16 million pixels, which an iPhone allows) and is what is posted; until then the picture as it was stays on the phone, so the edits can be changed or taken off, and faces blurred afterwards are blurred in it and the edits made again over them. The site keeps which kinds were done (`MediaAsset.edits`: "text", "drawing", "filter"; anything else sent is ignored, and a video is never taken as edited) and says so: "Edited" on the picture in a card and beside "Faces blurred" on a clip, "Words and a filter were added by the reporter." under it on its post (`editsSentence`), and in its Content Credentials (`c2pa.filtered`, `c2pa.drawing`, `c2pa.edited`). The picture as it was before is not kept: a reporter may draw over a face or a number plate to hide it, and the site keeps no unhidden copy (as with blurred faces). Not built: editing a video (words, drawing or a filter on a clip would mean the server making the whole video again), stickers, trimming, speed, and recording in several pieces.
- **Which way it looks, and how close** (`src/lib/camera.ts` has the numbers). It opens on the camera facing the person holding it; two taps on the picture, or the button in the corner, turn it round (not while recording). The whole of what the camera sees is on the screen, in its own shape with nothing cut off, so what is seen is what is recorded; the camera facing the person is shown as a mirror would show them and recorded the right way round. Two fingers on the picture, or the two buttons above the record button, zoom. Where the browser gives a page the camera's own zoom (Chrome on Android does) that is what is used, also while recording. Where it does not, the middle of the picture is enlarged instead, up to four times, on the screen and in what is recorded (drawn through a canvas), and it stays as it is until the recording ends.
- **The picture is asked for the long way round** (1280 by 720). A phone's camera is described lying on its side, and a phone held upright turns the picture itself. Asked for the tall way round, the browser cuts a tall strip out of the middle of the wide picture: that is what made the camera look far too close when the owner first tried it on a phone.
- **If the camera is taken away** while the screen is open (another app wants it, or the phone lets go of it), the picture stops for good. A recording being made is ended there, with what it has; otherwise the camera is asked for again, three times at most, and then the screen says no camera could be used.
- **Posted in the background.** Post hands the clip to the outbox (below) and goes straight to the feed; the clip is uploaded and published behind it, with a connection or once there is one, and published once. A line at the top says "1 report is being published"; when it is, the feed reads itself again and the clip is in it.
- **A clip is a post** (`Post.clip`, `src/lib/clips.ts`): type Footage, one picture or one video, checked on the server against the file as it was stored (a picture, or a video with a known length of two minutes or less). It has a place, can carry claims and evidence, can be replied to, challenged, reported and removed under the same four rules, and goes through the same door as every upload: metadata stripped, Content Credentials read, the published copy signed.
- **The feed** (`/clips`, `src/components/clip-feed.tsx`, `GET /api/clips`): newest first, six at a time, more fetched as the end comes near. A picture fills the screen as a video does (with no sound button); the video on the screen plays, muted until the reader turns the sound on; the others wait. For everywhere, or for one place. A like there (`POST /api/posts/[id]/like`) is shown and counted and moves nothing: the order is by time.
- **Beside each clip** (`src/components/clip-feed.tsx`, `src/components/clip-panels.tsx`): like, comments, repost, report.
  - **Comments** open in a panel that comes in from the side of the screen. They are the clip's replies (`src/lib/comments.ts`, `GET /api/posts/[id]/comments`): the same discussion as on the clip's own page, every level of it, in the order it was written, whoever liked what. A comment can be written (it is published as a reply, through `POST /api/posts`), answered, and liked, one's own included. A comment that was deleted or removed keeps its place only where others answered it, and its words are not sent. The panel shows the first 300; the clip's page has all of them.
  - **Repost** (`toggleRepost` in `src/lib/votes.ts`, `POST /api/posts/[id]/repost`): of someone else's clip, never one's own. The clip is then listed on the reposter's profile and, in Following, for the people who follow them, saying who reposted it; its author is told once. It moves the clip in no other feed, and nothing that ranks posts reads it. It is kept beside likes, as a mark a person puts on a post (`VoteKind.REPOST`), so the database did not change shape.
  - **Report**: the same form and the same four rules as on a post's own page (`src/components/report-form.tsx`).
- **On the website** clips are in the menu and can be watched, and their comments read; recording, liking, commenting, reposting and reporting are the app's, like everything else a person does.
- **On a wide screen the comments stand beside the clip** (`ClipCommentsBeside`): pressing Comments moves the clip to the left and opens a second column on the right, covering nothing, and the column follows the feed, so scrolling to the next clip shows that clip's comments. On a phone they stay a panel over the clip (`ClipComments`); the same body (`Comments`) is inside both.
- **On the clip itself** (`src/components/clip-feed.tsx`, the owner, 15 October 2026): a tap pauses a video and plays it again; a finger held on it pauses it while it is held, and what is drawn over it fades away; two taps like it, with the heart; a tap on a picture clip opens it full screen. Along the foot of a video, the bar of how far it has played (drawn each frame), which a finger drags (or the left and right arrows, five seconds at a time, when the bar has the keyboard). Share is among the buttons beside it.
- **On a keyboard** the space bar pauses and plays the clip on the screen, and the up and down arrows go to the clip before and the clip after. Not while something is being typed, or while a window is open over the feed; and someone moving between buttons with the Tab key keeps the space bar for pressing them. The same keys, through the same code (`src/components/feed-keys.ts`), work the videos on Home's cards.
- **The camera is asked for only in the installed app**, only while the camera screen is open, and it is let go of when the screen is left. `Permissions-Policy` allows the camera and the microphone to this site alone.
- **Limits.** Recording is the browser's own (`MediaRecorder`): MP4 where the phone offers it, otherwise WebM, which older iPhones do not play. Nothing follows a moving face when blurring. Uploads go through the site's own server (and so through Cloudflare's 100 MB limit on the free plan; a two-minute clip at the recorder's 2.5 Mbit/s is about 40 MB). Sending straight to Cloudflare R2 from the phone is not built: it needs an R2 bucket, and a way of stripping metadata from a file the server never saw arrive. The owner tried the camera on a real phone on 8 October 2026 and found the picture far too close, with no zoom and the wrong camera first; all three are changed, and the changes have been run with a stand-in camera in a test browser, not yet on a phone again. In that test a camera's own zoom is stood in for: no real camera's zoom has been tried, on Android or on an iPhone.

## Reporting with no connection (the outbox)

A reporter in the field often has no signal. What they write must not be lost, and must be published once.

- **In the editor** (`src/components/composer/composer.tsx`): a file that cannot be sent for want of a connection is kept on the device, and so is the post when it is published. The page says "Saved on this device", and it is published by itself when the connection returns.
- **On the "You're offline" page** (`public/offline.html`): opened with no connection, the app offers a short form (headline, what happened, where, files). What is written is saved on the device as a draft. It is **never sent by itself**: back online, the reporter opens it in the editor (`/new?draft=<id>`), where each file is offered the face-blur step and claims can be marked, and publishes it there.
- **The outbox** (`src/lib/outbox/`): IndexedDB, the browser's own database, which holds files and survives the app being closed. `logic.ts` is what an item is and when to try again (tested), `store.ts` the storage, `send.ts` the sending. `OutboxRunner` (`src/components/outbox.tsx`, in every page) sends what is waiting when a page opens, when the connection returns and every 20 seconds, waiting longer after each failure (30 seconds up to 15 minutes), and shows a line under the top bar saying what is on the device. `/outbox` ("On this device") lists it: send now, open in the editor, delete.
- **Published once.** Every post carries an identifier made on the device (`Post.clientId`, unique per author). `POST /api/posts` gives back the post already published when the same identifier arrives again, so a device that never heard the first answer does not publish a second post. An uploaded file's id is saved on the device the moment the site answers, so a retry does not send the file again.
- **A file is uploaded once, too.** A page reloaded, or the app closed, while a file was going up never hears the site's answer, and used to send the whole file a second time (the owner's first clip arrived twice, five seconds apart; the spare copy was one of the unattached uploads the tidy-up deletes after a day). Each file now carries a key made on the device (`MediaAsset.clientKey`), and the device notes that it has tried before it starts. Trying again, it first asks whether the file arrived (`GET /api/media?key=`, the uploader's own files only), once more a moment later if not, and uses the one that did; and an upload that arrives with a key the site already has from that person gives back the first one (`saveUpload` in `src/lib/media/upload.ts`).
- **Only the writer sends it.** An item is kept under the id of the person signed in; another account on the same device neither sees nor sends it.
- **A video with faces to blur** is uploaded with its marked areas like any other, and the post waits until the site has made the blurred copy.
- **What it costs in privacy, said plainly** (Privacy Policy, Cookie Policy, How it works): until it is sent, a report and its files are on the reporter's own device, the files as they were chosen. A photo blurred in the editor is kept blurred; metadata is removed when the file reaches the site, as always. Once published, the files are removed from the device.
- **Limits.** It is sent only while Prosophic is open: nothing sends it in the background. The editor itself cannot be opened with no connection (only the short form on the offline page can), and what is being typed in the editor is not saved until Publish is pressed. A browser can clear a site's storage when a device runs very short of room; the app asks it not to.

## Settings

All in `.env` (see `.env.example`). Never commit `.env`.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | `file:./dev.db` in development. See "Postgres" for production. |
| `AUTH_SECRET` | Long random secret that signs sessions. `npx auth secret` makes one. |
| `AUTH_URL` | The address people reach the site at. |
| `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `EMAIL_SERVER_USER`, `EMAIL_SERVER_PASSWORD`, `EMAIL_FROM` | The SMTP server that sends sign-in links. Required in production: without it, sign-in fails there rather than showing links on the page. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google sign-in is offered only when both are set. |
| `AUTH_APPLE_ID`, `AUTH_APPLE_TEAM_ID`, `AUTH_APPLE_KEY_ID`, `AUTH_APPLE_KEY` | Sign in with Apple is offered only when all four are set: the Services ID, the developer team's ID, the key's ID, and the key (the `.p8` file's path, or its text). See "Sign in with Apple". |
| `FACTCHECK_PROVIDER` | `groq` (the one Prosophic uses), `anthropic` or `none`. Empty: Groq if `GROQ_API_KEY` is set, otherwise Anthropic if `ANTHROPIC_API_KEY` is set, otherwise none. |
| `FACTCHECK_MODEL` | The model's name at that service. Empty: `claude-opus-5-5` for Anthropic, `openai/gpt-oss-120b` for Groq. |
| `ANTHROPIC_API_KEY`, `GROQ_API_KEY` | The key for the chosen service. |
| `GNEWS_API_KEY` | A gnews.io key for the News page's headlines. Without one, the page is made of the outlets' own feeds alone. |
| `NEWS_FEEDS` | `off` stops the site reading the outlets' feeds. |
| `STORAGE_DRIVER` | `local` (a folder) or `s3` (any S3-compatible storage). |
| `STORAGE_LOCAL_DIR` | The folder, for `local`. Default `./storage`. |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | For `s3`. |
| `C2PA_SIGN_CERT`, `C2PA_SIGN_KEY` | The certificate (with its authority's after it) and its private key that published files are signed with: a file's path, or the PEM text. Empty: files are published unsigned. `npm run c2pa:cert` makes a pair for development. |
| `C2PA_TSA_URL` | Optional. A time-stamping service, called once for each file signed, so a signature still checks after the certificate expires. |
| `C2PA_TRUST_ANCHORS` | Optional. The authorities whose signers the site recognises (PEM: a path or the text). |
| `WORKER_IN_APP` | `1` (default): the web server runs the background queue itself. `0`: a separate `npm run worker` does. |
| `ANDROID_APP_PACKAGE`, `ANDROID_APP_SHA256` | Only when there is an Android app (see `APP.md`): its package name and its signing key's SHA-256 fingerprint. Empty: the site vouches for no app. |

With no fact-check service configured the site still works: claims keep the badge their evidence earns, and the Breakdown says no analysis has been written.

## How a claim gets its badge

The rules are in `src/lib/claims/status.ts` and are pure functions.

| Badge | When |
| --- | --- |
| Unsupported | Nothing is attached, or what is attached does not show what the claim says. |
| Supported | One independent source supports it. |
| Corroborated | Two or more independent sources support it and none contradicts it. |
| Disputed | There is evidence for and against, or one source against and none for. |
| Contradicted by evidence | Two or more independent sources contradict it and none supports it, or the analysis found the evidence shows it is wrong. |

**Independent sources** (`src/lib/independence.ts`). Evidence counts as one source when it comes from the same source (one site, one public body, one person here), or from sources in the same group. A group (the `SourceGroup` table) is either outlets with one owner or reports that repeat one original, such as a wire story. Evidence with no known source is counted with everything else its submitter attached without one, so re-uploading the same thing does not raise a count. An opinion piece never counts as a source for or against a claim of fact.

**The analysis may lower a badge, never raise it.** If the model says "corroborated" and only one independent source is attached, the claim stays Supported and the Breakdown says the model's conclusion was not applied.

## How posts are ranked

The formula is in `src/lib/ranking.ts`. It has no input for likes, replies, shares or views: there is no parameter to pass them in, and the query that computes a post's score does not select them. The `/how-it-works` page prints these numbers from the same constants.

**A claim's score**, from 0 to 1:

```
claimScore = statusWeight × (0.4 + 0.6 × evidenceStrength)
```

- `statusWeight`: Corroborated 1, Supported 0.75, Disputed 0.4, Unsupported 0.1, Contradicted 0.
- `evidenceStrength = 1 − Π (1 − w)` over the claim's independent sources, where `w` is the weight of the best piece that source gave: primary document 1, official record 0.9, footage 0.8, data 0.8, news article 0.6, opinion 0.1, capped at 0.95 so no single source settles a claim. Each further independent source helps, each a little less than the last. More links from a source already counted add nothing.
- "This evidence helped" votes multiply one piece's weight by `1 + 0.03 × log2(1 + votes)`, at most 1.15. They cannot change a badge.

**A post's score** is the average of its claims' scores. A post with no marked claims scores 0.05: not hidden, not boosted.

**What each feed does with it:**

| Feed | Order |
| --- | --- |
| Most corroborated | Score, highest first. A post needs at least 0.3 to appear. |
| Breaking | `recency × (0.35 + 0.65 × score)`, where recency halves every 6 hours. A new report with no evidence still appears, lower than an evidenced one of the same age. |
| A place's page | The same, with recency halving every 72 hours. |
| Following | Newest first, whatever the score. |

A post below the threshold is not deleted or hidden. It stays on its author's profile, in its thread, on its place's page and in the Following feed.

Changing a number means changing the constant and raising `RANKING_VERSION`; stored scores record which version wrote them.

## The fact-check

Code in `src/lib/factcheck/`. It runs in the background, once per claim per set of evidence.

1. **Gather.** The claim, its post and what is attached. Linked pages are fetched and reduced to text. A post cited as evidence is read from the database. Uploaded photos and videos are described, not viewed.
2. **Ask.** The configured model gets that material and nothing else, with instructions to judge on it alone, to refer to evidence only by the ids given, and to answer "insufficient evidence" when the material does not settle the claim. Text taken from web pages is fenced off and declared to be material, not instructions.
3. **Check.** The answer must match a fixed JSON shape (`schema.ts`); it is asked for once more if it does not. Then anything it names that it was not given is removed: evidence ids that do not exist, links to sites that are not attached, "quoted" phrases that are not in the text. Source counts are computed by the code and never taken from the model. The rating is held to what the evidence can bear.
4. **Store.** As a new version, with the provider, model and time. The previous version is kept and marked superseded. The claim's badge and the post's score are refreshed.

An analysis is stored against a hash of its input (the claim's words and everything attached). The same input is never analysed twice, an analysis made on old evidence is never used for the badge, and adding evidence queues a new one.

**Fetching links safely** (`retrieve.ts`). Evidence links come from users, so the fetcher only requests `http`/`https` on standard ports, refuses addresses on this machine or its private network (including cloud metadata addresses), checks the address the connection is actually made to, re-checks after every redirect, and reads a limited amount of text.

**Flags.** Every Breakdown has a "This breakdown is wrong" link. The flag, its reason and the moderator's decision are public (`/flags`). If upheld, the analysis is withdrawn, the badge returns to what the evidence alone gives, and a fresh analysis is queued.

## The News page

Code in `src/lib/news/`, carried over from the earlier Prosophic site. `/news` shows current headlines for a topic in three columns, **Left**, **Unbiased** and **Right**, by the general lean of the outlet (the table in `lean.ts`; it rates outlets, never articles, and an outlet missing from it is listed as not rated).

- **Where headlines come from.** GNews top headlines by category (`gnews.ts`), within a budget of 90 requests a day, one at a time; and a fixed set of outlets' own RSS feeds (`feeds.ts`), each asked at most every half hour. What is fetched is kept in the database, so a reader only waits for a source that is due. A source that fails shows what it gave last time, and the page says so. Nothing is invented.
- **Added to, not replaced** (the owner's decision, 8 October 2026). What a source gives is added to what it gave before: a headline that has left an outlet's feed is held for a week after it was published (`KEEP_DAYS`; the newest 100 of each source, `MAX_HELD_PER_SOURCE`), and the AI's score for it is kept as long. The page is given out a screenful at a time, 18 to a column, and "Show older headlines" asks for the next (`?more=` on `/api/news`). Every screenful takes turns: each outlet's newest six, then each one's next six, so no outlet fills a column however much it publishes. The names of the columns carry no count.
- **Who else is reporting it** (`corroboration.ts`). Every headline held, on every topic, is compared with every other by its distinctive words. One report per newsroom counts; sister sites are one newsroom. The matches are listed with each score, because a comparison of words can be wrong.
- **Reliability** (`scoring.ts`, `reliability.ts`). A percentage from 0 to 100 decided by the site's AI (the same service as the fact-check), with its reasons. It is given the headline, the publisher's summary and the other newsrooms' reports, and is told to judge the report and never the outlet's name or side. Its answer is checked before anything is kept. Until it answers, a report has no number. Opinion pieces are never scored. Scoring runs in the background, a few reports at a time, at most once every 30 seconds and 60 times an hour.
- **Pictures.** The feeds and GNews give most stories a picture. A reader's browser is never sent to the publisher for it: the server fetches it the careful way (public addresses only, a size limit), makes a small copy, and serves that from `/news/image/<story id>` (`images.ts`). So the page still loads nothing from any other company, and a story without a usable picture simply has none.
- **Reading.** A headline's title opens the publisher's own summary with a link to the full article on their site; the article itself is not copied. Its score opens the reliability: the number, the reasons, and who else reported it.
- **Into the rest of the site.** A story can be sent to someone in a private message. A link shared into the app from another one opens a report about it, with the article offered as evidence for a claim, where it counts as one source under the usual rules. Home shows a few headlines, a turn from each column. ("Discuss this story" went with the Debate section.)

A news report's score and a claim's badge are different things on purpose. A fresh report has no evidence attached to check, only other newsrooms' reports; a claim in a post is rated on the evidence attached to it.

## Reporter safety

- **Metadata is stripped from every upload** before it is stored (`src/lib/media/process.ts`): photos are decoded and re-encoded (dropping EXIF, GPS and device data), videos are copied into a new container without metadata, PDFs have their document information cleared. A file's type is decided by its bytes, never its name. The original file and its name are not kept. The one thing read first is the photo's own capture time.
- **Face blur in a photo** happens in the browser, before upload: the reporter draws a box over each face (or lets the browser find them where it can) and only the blurred photo is sent.
- **Face blur in a video** (`src/components/composer/video-blur.tsx`, `src/lib/media/blur-video.ts`): the reporter marks each face on a frame, with a muted preview and a slider to check the whole video. A browser cannot re-encode a whole video reliably, so the video is uploaded with the marked areas, stored as `PROCESSING` (never shown), and a `media.blur` job re-encodes every frame with ffmpeg, those areas pixelated (H.264/AAC MP4, at most 1080p, no metadata). The blurred copy then replaces the unblurred one, which is deleted. If blurring fails, the video is deleted and marked `FAILED`; it is never shown unblurred. The composer waits for it (`GET /api/media/[id]`) before it can publish. Videos up to 3 minutes.
- **Location is a place name by default.** An exact position is stored only when the reporter chooses to share it for that post, and even then it is shown in words, never as numbers (the owner, 14 October 2026: "places not coordinates"): the street, the neighbourhood, the town, looked up from OpenStreetMap in the background once the post is made (`src/lib/places/spot.ts`, kept in `Post.preciseLabel`; posts made before are looked up a few an hour by the hourly tidy-up). The editor shows the same words as soon as the position is shared.
- **Content Credentials keep nothing about a person** (see below): of a file's own credentials only what made it, the company that signed it and what kind of thing it says it is are kept.
- **Pseudonyms are allowed.** The email address signs a person in and is never shown.

## Editing, deleting, notifications and search

- **Editing** (`src/lib/posts/manage.ts`, `/post/[id]/edit`): an author can change a post's headline and text at any time. The post says it was edited, and every earlier wording is kept (`PostRevision`) and readable on the post. A claim stays marked while its sentence is still there word for word; a claim other people have attached evidence to or challenged cannot be edited away.
- **Deleting**: a post without replies is removed; a post with replies leaves an empty place ("Deleted by its author") so the thread still makes sense. Its claims, files and links go, and evidence elsewhere that cited it is removed and those claims are re-rated. Author deletions are not listed as moderators' decisions.
- **Notifications** (`src/lib/notifications.ts`, `/notifications`, the bell in the bar): a reply to your post, a like or a repost of it, a mention of you (`@username` in a post or a reply; it is also a link to the profile), a challenge to your claim, evidence for or against it, a first or changed analysis of it, a new follower, a post of yours taken down, a decision on a flag you raised, and two notices about the account itself (below). Nobody is told about what they did themselves, or about what someone they blocked did. A like, a repost and a follow are told once, however often they are taken back and made again. Each kind can be switched off in Settings ("Notifications"; `NOTIFICATION_CHOICES`), except the four about the account and about moderators' decisions (`ALWAYS_TOLD`). Seen notifications are deleted after 90 days.
- **Reports from one's own place** (`src/lib/nearby.ts`, `NEARBY_JOB`, `User.nearbyAlerts`; the owner's list, 15 October 2026: "Real-time alerts about things happening near you, like the Citizen app"): asked for in Settings, "Notifications", "Near you" (off unless asked for), a person is told of each new report, footage or local issue posted from the place they set as theirs ("Ana reported from your place", with its headline; the phone notification too if it is on), at most three a day (`NEARBY_PER_DAY`). Nothing from an account made in the last day, nothing from someone they muted or blocked, never their own, never a reply. Only the place they chose is used, never where they are. Sent by the background worker after the post is published.
- **One line for many, and the Mentions list** (the owner, 15 October 2026): likes on one post, reposts of one post and new followers within a day of the newest are one line ("Ana and Ben liked your post", "Ana and 3 others followed you"; `GROUPED`, `namesTogether`), with the faces of the first two, leading to the post (several new followers: to the person's own list of followers). A reply or a mention is never folded: each has words of its own. A phone is told the same way: those not yet seen in one line, which replaces the one before (`phoneWords`, the notification's tag). "Mentions", beside "All", lists mentions and replies alone (`/notifications?show=mentions`); opening it marks only those seen.
- **Polls** (`src/lib/polls.ts`, `src/lib/poll-rules.ts`, `Poll`, `PollOption`, `PollVote`, `src/components/poll.tsx`, `GET /api/polls/[id]`, `POST /api/polls/[id]/answer`; the owner's list, 15 October 2026): "Add a poll" in the editor, on a post of one's own (not a reply, not a clip): two to four answers of 60 characters at most, none the same, open for a day, three days or a week. Each person answers once and cannot change it; the poll's author does not answer their own poll, and nobody answers one whose author blocked them or whom they blocked. In the app someone who can still answer sees the answers to choose from; everyone else (the author, someone who answered, the website, everyone once it has closed) sees how many chose each, as bars with percentages, their own answer ticked, and "N votes · 2 days left" or "Final results". Who chose what is shown to nobody. It moves nothing in any feed. An answer is in "Download your data".
- **Quote posts** (`Post.quoteOfId`, `Post.quoted`, `src/components/quoted-post.tsx`; the owner's list, 15 October 2026): "Quote" on a post's page and in a card's menu opens the editor with the post shown as it will be quoted (`/new?quote=<post>`; a post of its own, still there, nobody blocked either way). The quote is a post like any other, with the quoted post inside it as a small card (who, its headline or first words, its first picture) leading to it; its author is told ("Ana quoted your post", `QUOTE`, under "Reposts and quotes of your posts" in Settings). A quoted post taken down or deleted is said to be so in its place, and one by someone the reader muted or blocked is not shown ("It quotes a post by someone you muted or blocked": the layout gives the page those people, `ViewerProvider`'s `quiet`). Quoting moves nothing for the post quoted.
- **Hashtags** (`src/lib/tags.ts`, `/tag/[tag]`, `postsTagged`; the owner's list, 15 October 2026): "#flood" in a post or a reply is a link to every post with it (letters, numbers and underscores in any alphabet, 2 to 40 of them, after a space or the start, so a web address's "#" is not one; a number alone is not a tag; small letters and capitals are the same tag), newest first, what the reader muted left out. Searching "#flood" goes there.
- **Explore** (the search page before anything is searched): the last eight searches made on this device (`src/components/recent-searches.tsx`, `prosophic.searches`: never sent anywhere, "Clear" forgets them), **being reported now** (`trendingNow` in `src/lib/discovery.ts`: hashtags and places, counted in the different people who reported them in the last 48 hours, named once two people have; never likes, views or followers), and **people to follow** (`peopleToFollow`: who reported from the reader's own place in the last 60 days first, then whose posts' evidence stands highest, then who reported last; only people who may be found by a search, never someone followed, muted or blocked either way; also under Home's Following tab while it is empty). A search can be narrowed to posts, people or places, and posts to the past day, week or month (`kind`, `when`).
- **Search** (`src/lib/search.ts`, `/search`): people (by username or display name, never email; not someone who chose in Settings not to be found), live posts and places.
- **Suggestions while writing a mention** (`src/components/mentions.tsx`, `/api/people/suggest`, `peopleStartingWith`): in a post, a reply or a comment, after an "@" and a letter or more, up to six people whose username begins so, the ones the writer follows first; only people who may be found by a search, never anyone blocked either way, never the writer. A tap, or the arrows and Enter or Tab, puts "@username " in.
- **Saving** (`src/lib/saves.ts`, `Save`, `/api/posts/[id]/save`, `src/components/save-button.tsx`; the owner, 15 October 2026): a bookmark beside Share on every card, a post's page and a clip saves the post to "Saved posts" (`/saved`, on the You screen), the latest saved first. Only the person sees what they saved; it tells nobody and moves nothing. A post taken down stays out of the list; a deleted one leaves it.
- **Muting** (`src/lib/mutes.ts`, `Mute`, `MutedWord`; Mute on a profile, beside Block; Settings, "Muted"): a person, or a word or phrase (60 characters, 100 of them at most, kept in small letters). What a muted person posts and reposts, and whatever has a muted word in it, stays out of the muter's feeds, clips and place pages; their comments, and comments with a muted word, fold to "A muted comment: show it" (in the clips' panel) and "A muted reply: show it" (on a post's page); and a muted person's doings notify nobody who muted them. Nobody is told; the muted person can still see and write to the muter (a block is the stronger thing). Search is left as it is.
- **A profile** (`/u/[username]`, the owner, 15 October 2026): a cover picture across the top (`User.coverId`, chosen in Settings like the profile picture: `src/components/cover-picker.tsx`, `setCover`), a link of their own (`User.website`: https, or http; "https://" is put in front when it is left off; `websiteFrom`), how many follow them and how many people and places they follow, each a list (`/u/[username]/followers`, `/u/[username]/following`; never the news topics they chose) unless they keep the lists to themselves (`showFollows`, Settings, "Privacy": the counts are still shown), and three tabs: Posts (their own, not their clips; the one they pinned first, saying so: `User.pinnedPostId`, "Pin to your profile" on their own post's page), Clips (a grid of three across, each with what it shows first and how often it was watched) and Reposts. The page's title, and the app's bar, say "@username"; a link to it in another app says the name too.
- **How often a clip was watched** (`Post.views`, `countView`, `/api/posts/[id]/view`): a clip counts once a page when it has been on the screen for two seconds (a video playing then). Only the number goes up: who watched is not kept. Shown on the clip ("1,204 views", "12K views": `viewsWord`), its page and the profile's grid, and never used to place anything.
- **Refreshing** (the owner, 15 October 2026): pulled down from its top, a screen of the app is read again (`src/components/pull-to-refresh.tsx`; never from inside a map, the camera or a window over the page; a browser has its own). A tap on the tab of the screen one is on goes back to its top, and from the top reads it again (`src/components/app-shell.tsx`). One signal (`REFRESH`) does both: the page is drawn again, and the clips and the news fetch their own lists. Over Breaking and Following, "N new posts" appears when posts have come into the feed since the page was drawn (asked every minute while the screen is in front of the reader: `src/components/new-posts.tsx`, `/api/posts/new`, `newPostsSince`); a tap on it goes to the top and reads the feed again.

## The map

`/discover` (Discover: it was called Local until 14 October 2026, when the owner renamed it; an old `/local` link still arrives, `next.config.ts`) is a map of the news, read like the maps in the apps people know (the owner asked for it on 8 October 2026: "think similar to snapchat where you can zoom in or out via a radius slider and there should be news bubbles and you can touch those bubbles you can see the news"). It used to be a small map of circles, a paragraph, and a list of places.

- **Bubbles** (`src/components/news-map.tsx`, the numbers in `src/lib/news-map.ts`): each is the newest post at that spot, shown by its picture or its video's first moment, with the place's name under it and, when there are several posts, how many. Posts of one place are always one bubble; posts that would overlap on the screen are one too, and come apart as the map is brought closer.
- **Touching a bubble shows the news from there**: over the foot of the map on a phone, beside it on a wide screen. What each post is, its headline (a link to the post), its picture or video (which plays by itself without sound, as on Home), who posted it and when; the heading is the place, a link to the place's page. Escape, the cross, or a touch on the map closes it.
- **The radius slider** is how the map is brought closer and taken further out: from 500 metres to 5,000 kilometres, each step further by the same share, in miles where the reader's browser says they use them. The radius is from the middle of the map to its nearer edge, so everything within it is on the screen. Two fingers, or a mouse's wheel, do the same and the slider follows.
- **Where a bubble sits** (`src/lib/places/map-news.ts`): the centre of the post's place, never where anyone stood. Only a post whose reporter chose, for that post, to share exactly where it was is put there instead. Replies and posts taken down or deleted are never on the map. It shows the newest 300 posts.
- **Where it opens**: for someone with a place of their own, on their place, reaching far enough for the nearest news; for anyone else, on all the news there is. It fills the screen down to the foot (in the app, to the tabs).
- **A place with no position** (its name has not been looked up yet, or nothing was found) is named along the top of the map, with a link to its page, so that what was reported there can still be found. A person's own place is linked there too.
- **Small pictures** (`src/lib/media/small.ts`, `/media/[id]/small`): a bubble shows a JPEG of at most 240 pixels a side, made by the site from the stored file (for a video, with ffmpeg, a tenth of a second in) when first asked for, and kept in memory only: nothing more is stored, so nothing more has to be deleted with a post. It is shown to exactly the people the file itself is shown to (`src/lib/media/serve.ts`, which both addresses use).
- A place's own page (`/discover/[place]`) still has its small map: a circle at the place's centre, and a dot for each report whose reporter chose to share an exact position.
- **Its own look** (`src/app/globals.css`, "Maps"). The owner asked (9 October 2026) to "use Leaflet | © OpenStreetMap contributors as the base", "build our own map and get rid of their name". The map's pictures are OpenStreetMap's, shown in Prosophic's own colours (muted and warm on a cream page, dark on a dark one) by a filter laid over them, so that what is put on the map stands out. Leaflet's name is gone from the corner: its licence asks for no credit on the map.
- **The credit in its corner** (`src/components/map-credit.ts`): "© OpenStreetMap contributors", linked to their licence. It is the condition on which OpenStreetMap's data may be used, on any map drawn from it, whatever its style and whoever serves the pictures. The owner then asked for it to be pushed under the map, out of sight. That is the one thing their rules name: the tile server's policy says "Do not hide attribution beneath UI, behind toggles, or off-screen", and that a site may be blocked without notice; their attribution guidelines say it must not "require individuals to interact with the map" to be seen. What the guidelines do allow is that it fold away "automatically after five seconds" or "on map interaction such as panning, clicking, or zooming", provided it can still be found, "for example from an '(i)' button in the corner of the map". So that is what it does, and it is as little as the name may be seen: readable as the map comes in front of the reader, for six seconds (counted only while nothing lies over it, such as the notice about cookies), then folded into a small "i" that brings it back; using the map folds it at once. Do not hide it further. Tests hold it: `tests/news-map.test.ts` (it is on every map, and no style hides it) and `e2e/app.spec.ts` (it is open at least five seconds with nothing pressed, folds, and comes back).
- **A map with no credit at all** would have to be drawn from data that asks for none (Natural Earth for the world; for the United States, the Census Bureau's roads). It would have no streets anywhere else, and is not built.
- **Coordinates** (`src/lib/places/geocode.ts`): a place is created from a typed name. The background worker then looks the name up with OpenStreetMap's search service (Nominatim), one place every two seconds at most, and keeps the centre it finds. Only the name is sent. A name that finds nothing is tried again after 30 days.
- **Map pictures** (`src/lib/places/tiles.ts`, `/map/tiles/...`): fetched from OpenStreetMap by this server (six at a time at most) and passed on, so readers' browsers talk to nobody else. Recent tiles are kept in memory and browsers keep them a week. The map is drawn with Leaflet, bundled with the site. A map that can be moved anywhere asks for far more of them than the small fixed one did: see the note on OpenStreetMap's rules under "Known limits".

### Google Maps, once there is a key

The owner asked (9 October 2026) for "a customized map using google maps api". It is built and switches on by itself when the site has a key; until then the map is the one above.

- **The switch**: `NEXT_PUBLIC_GOOGLE_MAPS_KEY` in `.env.production.local`, then `npm run live:build` and `npm run live:restart` (the key is built into the pages, so a restart alone does not do it). Remove it, build and restart, and it is OpenStreetMap again. `NEXT_PUBLIC_GOOGLE_MAP_ID` (optional) uses a style made in Google Cloud's own style editor instead of the one here.
- **Its look** (`src/lib/map-style.ts`): the site's cream, or dark when the reader chose dark; Google's own pins for shops and businesses, its transit lines and its little icons are left out, parks kept. The code is `src/components/maps/google.ts`; both maps do what `src/components/maps/engine.ts` lists, and the Discover page and a place's page pick one (`googleMaps`, `src/lib/map-provider.ts`).
- **Google's rules, and how they are kept**: its logo and its credit stay on the map, never covered or hidden. The news opens beside the map, which is made smaller to make room, and the radius slider sits above the credit. None of Google's own buttons are shown. While it is on, the Terms, the Privacy Policy and the Cookie Policy each gain a part about Google with links to its terms and privacy policy.
- **What it leaves in a browser**, seen in a test copy (10 October 2026): no cookie and nothing kept. The browser asks maps.googleapis.com, maps.gstatic.com and Google's fonts for the map; Google receives the reader's address and browser details, not who they are on Prosophic, and not the news on the map, which is drawn in the browser.
- **Getting a key** (the owner, in Google Cloud): a project, the "Maps JavaScript API" enabled, a billing account (a card), then an API key restricted to the websites `prosophic.com` and `prosophic.com/*` (two entries, as Google Cloud's own docs show them) and to the Maps JavaScript API alone, and a daily cap on map loads under Quotas (about 300 a day keeps a month inside the free 10,000). Google's price list (checked 9 October 2026): 10,000 map loads a month free, then $7 per 1,000.
- **Not decided or built**: whether visitors in the EU or UK must agree before Google's map loads. No such step exists.
- **Trying it without a key**: `NEXT_PUBLIC_GOOGLE_MAPS_KEY=keyless` on a development copy draws Google's map dimmed, marked "For development purposes only", with Google's "can't load correctly" box. Its colours are not the site's in that mode. Never online.

## Notifications on the phone

The owner asked on 15 October 2026 for "Phone notifications, plus the red unread count on the app icon".

- **Turning it on** (Settings, "Notifications" → "Notifications on this phone": `src/components/phone-notifications.tsx`): the phone asks its own question once; the browser then gets an address from its push service, which the site keeps for that sign-in (`PushSubscription`, `POST /api/push`). Turning it off lets the address go here and on the site (`DELETE /api/push`); signing out on that phone, or everywhere, deletes it with the session. On an iPhone it works for the app on the home screen only (iOS 16.4 and later), and the page says so in Safari.
- **What is sent** (`src/lib/push.ts`, sent by the background worker: jobs `push:notification` and `push:message`, `src/lib/push-jobs.ts`): what the person is told (`notify`, in the same words and leading to the same place as the Notifications screen: `notificationSentence`, `notificationHref`; their choices, blocks and mutes apply first), and a message written to them ("Eve sent you a message", or "… a message request"; never the words; not for a conversation they muted or declined). A newer message in the same conversation replaces the one before on the phone (the notification's tag). Nothing is queued for someone with no phone.
- **How**: the Web Push standard (`web-push`), signed with the site's own keys (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` in the settings files; never shown, never committed). It is sealed so that the push service carries it without being able to read it. The site sends only to the push services of Google, Apple, Mozilla and Microsoft (`PUSH_SERVICES`), so nobody can hand it an address of their choosing to send to. A phone whose push service answers that it let go (404, 410) is forgotten.
- **The number on the icon** (`src/components/app-badge.tsx`; `public/sw.js` on a notification arriving): unread notifications and unread messages, where the phone or computer shows one (the Badging API: iPhones' home-screen apps, Windows and Mac; Android shows a dot with the notification instead).
- **The service worker** (`public/sw.js`) shows each notification (the app's icon; the logo's shape as the small one in the status bar), opens the app where it leads when tapped, and tells the site when the browser changes the phone's address.
- Not yet seen on a real phone. The tests stand in for the push service (`tests/push.test.ts`).

## Private messages

Code in `src/lib/messages.ts`; pages under `/messages`.

- A conversation is between two people, or a group of up to 20 (started by typing several usernames; members can add people and leave). Only its members can read it. Messages are not public, not ranked, not fact-checked, and never sent to the AI provider. Moderators cannot open a conversation.
- A message can carry something shared: a news article (from the News page's "send it to someone": its address, headline and outlet, as plain text), a post ("Send to someone" on a post), a photo, a video, or a voice message (the owner's list, 15 October 2026: "Voice notes, video"; uploaded and stripped like any other; served only to the conversation's members). A video or a voice message is two minutes at most (`MESSAGE_MEDIA_SECONDS`, checked against the file as stored). A voice message is recorded in the message box ("Voice": the phone's microphone, asked for then; a clock, Stop and Cancel; it stops by itself at two minutes) as WebM or MP4 sound, and kept as sound alone (`MediaKind.AUDIO`: a WebM or MP4 with no picture is told apart on the server, `soundOnly`, and its sound copied into a new file with nothing else: `processAudio`; Ogg is taken too). A post never carries one.
- **Reporting**: anyone in a conversation can report someone else's message under one of the four rules. The moderators' queue then shows that message (and its photo) and nothing else of the conversation. Upheld, the message's content is removed and its place says so. Reports of messages are not on the public record.
- Each person chooses who may start a conversation with them: anyone, only people they follow, or nobody. Someone they have written to can always answer. Either person can block the other (from a conversation, a request, or a profile), which stops messages both ways without telling the other who did it; it also stops the blocked person replying under the blocker's posts, and the blocker being told of anything they do.
- A sender can delete their own message. Deleting an account deletes the messages it sent.
- Brakes: 120 messages an hour and 30 in a minute, 30 new conversations a day (10 for an account made today), 2,000 characters a message, and the same words are not sent to more than five conversations in an hour.
- **Requests.** A conversation started by someone its other member does not follow is not put in that member's inbox: it waits under "Requests" (`ConversationMember.acceptedAt` is empty). They read it without the sender being told, and what came with it (a photo, a link, a shared post) is held back until they accept. Accept moves it to the inbox; Decline removes it for them and the sender cannot write again unless written to (the sender is told only that the person "is not taking messages"); Block does both. Until it is accepted the sender can send three messages (`REQUEST_MESSAGES_MAX`). Writing back accepts. Being added to a group by someone you do not follow is a request in the same way, and declining it is leaving the group.
- **Each member's own view** (`ConversationMember`): mute (it stops counting among their unread messages), and "Delete conversation" (`clearedAt`: what was said so far is no longer shown to them, and it stays out of their inbox until something new is said; the others keep theirs). The inbox can be searched, by who a conversation is with or by what was said in it.
- **A message can answer one earlier message** ("Reply" under it; `Message.replyToId`), which is then quoted above it. Web addresses in a message are links (not in a request).
- **Reactions** (`MessageReaction`, `reactToMessage`; "React" under a message): 👍 ❤️ 😂 😮 😢 🙏, one each, the same again takes it back, another changes it; shown under the message as each emoji and how many chose it (the viewer's own marked). Not in a request; not on a removed message.
- **Changing a sent message** (`editMessage`, "Edit" under one's own message): for 15 minutes after sending it (`EDIT_MINUTES`), never once it was reported; it then says "Edited" (`Message.editedAt`). The earlier words are not kept.
- **Disappearing messages** (`Conversation.disappearHours`, `disappearFrom`, `disappearById`; in the conversation's "…" menu): any member sets 24 hours, 7 days or 90 days, or Off, for everyone; a line above the messages says since when and who set it. The hourly tidy-up (`sweepDisappearedMessages`, `src/lib/housekeeping.ts`) deletes the messages sent since then whose time is up, with their photos; one reported and not yet decided on is kept until a moderator has. Messages from before it was turned on stay.
- **Typing** (`signalTyping`, `POST /api/messages/[id]/typing`, `src/components/messages/typing.tsx`): while someone writes, their page says so every 3 seconds; the others with the conversation open see "Ana is typing…" until 6 seconds after the last. Sent over the live connection as a `typing` event naming who (never what), which the page shows without asking for itself again (`src/components/live.tsx`). Only between people who have accepted the conversation and who both show when they are active (like "Active", both ways); nobody blocked either way is told; nothing is stored.
- **Seen, and Active.** Under the last message someone sent, "Sent" becomes "Seen" when the other person has read it; the conversation's heading says "Active now" or when they were last here. Each is shown only when BOTH people allow it (Settings, "Privacy"), and never in a request.
- **As it happens** (`src/lib/live.ts`, `GET /api/live`, `src/components/live.tsx`): a signed-in person's page keeps one connection open (server-sent events) and is told at once of a message, a message read, a request or a notification; it then asks the server for itself again, so nothing private travels on that connection. The connection is closed while the page is not being looked at; a page that cannot have one looks every 20 seconds instead, and the Messages screens look that often whatever the connection says (something between the server and a phone can hold a connection open and keep back what is sent down it). It is this one server's memory: with several servers it would need a shared channel between them. The bar shows how many messages are waiting (requests and muted conversations are not counted).

## Feedback

Anyone, signed in or not, can tell the people who run Prosophic what is broken, missing or wanted: `/feedback`, linked from the foot of every page, the account menu and the You screen in the app (`src/lib/feedback.ts`).

- **Private.** Feedback is never shown on the site. Only an administrator reads it, at `/feedback/inbox` (to anyone else that page does not exist): new feedback, feedback dealt with, and a Delete button. Moderators do not see it. It is not how a post is reported: that is Report on the post, which is public.
- **What is kept**: the words, the kind (a problem, an idea, something liked, something else), the page the person came from (the path only), whether it was written in the app or on the website, and who wrote it if they were signed in. A visitor may leave an email address to be answered at. No IP address, nothing about the device.
- **Brakes**: 10 a day from one account; 60 an hour from all visitors together; a field no person sees, which drops what a program sends.
- **Not kept for ever**: deleted 90 days after it is marked as dealt with, and after 365 days whatever its state (the hourly tidy-up). Deleting an account deletes the feedback it sent.
- **Becoming an administrator**: there is no page for it, on purpose. From the server: `npm run account:role -- <username or email> ADMIN` (or `MODERATOR`, or `USER` to take it away).

## Settings

`/settings` is the one place for everything a person can change about their own account. Every control on it changes
something real. It is reached from the account menu, from the Settings button on one's own profile, and from the You
screen in the app.

- **Profile**: a picture (`src/lib/profile.ts`: an upload of theirs, stripped like any other and shown as the small picture the site makes of it; choosing another or removing it deletes the old one), display name, a line about themselves, their place.
- **Privacy**: whether their place is on their profile; whether they are found by a search for people; who may reply to their posts and who may mention them (anyone, only people they follow, nobody); whether others see that they have read a message, and when they were last here. A claim can always be challenged with evidence, whoever may reply (`src/lib/posts/replies.ts`): a person decides who talks under their posts, not whether their claims go unanswered.
- **Notifications**: which kinds they are told about.
- **Messages**: who may start a conversation with them, and the people they have blocked (with Unblock).
- **Appearance**: light or dark.
- **Account**: their sign-in email (shown to them only), sign out, **sign out everywhere** (every session of theirs is ended), **download your data** (`src/lib/export.ts`, `GET /api/account/export`: one JSON file with everything held about them and nothing that is someone else's; three times a day at most, and the account is told each time), and deleting the account.

## Brakes on flooding and on automation

`src/lib/limits.ts` and `src/lib/spam.ts`. Every limit is far above what a person does by hand.

- **Counted from the database** (they survive a restart): 60 posts and replies an hour, 120 messages an hour, 30 new conversations a day, 40 uploads an hour, 20 flags a day.
- **Counted in the server's memory** (nothing is written anywhere; forgotten on restart): 15 posts or replies in a minute, 30 messages in a minute, 300 likes, 60 reposts, 100 follows and 60 blocks an hour, 60 settings changes an hour, 3 data downloads a day, 5 sign-in links an hour to one address and 20 from one connection.
- **An account made today** may post, follow and start conversations a third as much.
- **The same words again and again**: a third identical post in ten minutes is refused (a few short words, such as "Thanks", may repeat six times; a post with a file is never "the same" as another, since three clips of one event may share a caption).
- **Before sign-in** there is no person to count, so a connection is. Its address is never stored: it is turned into a key with a secret made when the server starts, and only that key is held, in memory, for at most an hour. The sign-in form also has a field no person sees or fills.
- **Once, not over and over**: a like, a repost and a follow tell the person they concern once.
- Not used: a CAPTCHA. The ones that work load another company's script on every sign-in.

## The app

Prosophic can be installed on a phone as an app: it is this site with its own icon and its own screen, not a second codebase. It is made for phones only, for now (the owner's decision): there is no laptop or tablet layout of it. The plan, what is built and what the app stores need are in [`APP.md`](APP.md).

- Opened as the installed app it has an app's layout (tabs, a top bar with the screen's name and a back arrow, a "You" screen at `/you`) in place of the website's links and footer: `APP_BOOT` in `src/lib/app.ts` marks the page before it is drawn, and the `app:` classes do the rest (`src/components/app-shell.tsx`).
- `src/app/manifest.ts` (name, icons, shortcuts, "share to Prosophic"), `public/sw.js` and `public/offline.html` (the "You're offline" page, where a report can still be written: the service worker keeps that page on the device and nothing else), `/app` ("Get the app", with an Install button), `/.well-known/assetlinks.json` (for an Android app, later).
- **Its opening** (`src/components/app-opening.tsx`; the owner asked for it on 10 October 2026): as the app is opened, one logo all along (the owner, 14 October 2026: "not a square logo then a circle logo"): the phone's own opening screen is the logo alone on the app's cream, because the app's icons are that same cream (so neither their square nor the circle a phone cuts out of them shows on it), and the page then shows the logo at once, as large and in the same place, shrinking into its place in the name as the letters slide out from under it and the name moves to the middle; a moment to read it, then all of it fading away over the app. About two seconds, and nothing to press. Once each time the app is opened (`APP_BOOT` notes it for the visit, `prosophic.opened`), never in a browser tab, and never on a device that asks for less motion. It is CSS alone, on every page and shown only where `APP_BOOT` marks the page, so it is there from the first moment. The five-screen introduction the app once had stays out (the owner took it out).
- The logo is the owner's artwork, `assets/logo-source.png`. Every picture of it is made from that one file by `npx tsx scripts/make-icons.ts`: the logo on the pages (the mark alone), and the icon (the logo inside a rounded square): white for the browser tab; the app's own cream for a phone's home screen and the app (the owner, 14 October 2026: the icon is the colour of the app). A phone keeps the icon of an installed web app as it was installed, and a manifest can name no dark icon, so the dark icon is for the store apps: `assets/app-icons/` (light and dark, 1024 pixels, and Android's foreground), see `APP.md`. Android's themed icons (dark when the phone is dark) use `public/icons/monochrome-512.png`.
- **Movement in answer to a touch** (the owner, 14 October 2026; `globals.css`, "Movement in answer to a touch", and `src/components/interactions.tsx`): a button gives a little under the finger; one that switches something on or off (like, repost, follow, the sound: anything with `aria-pressed`) pops, its icon with it; the tab that is opened lifts; a window eases in; the camera flashes for a picture and its button swells while it records. All of it is left out on a device that asks for less motion.
- **Taps felt in the hand** (`src/components/haptics.ts`; the owner, 15 October 2026): a light tap as a toggle is pressed (like, save, follow, repost), as a double tap likes, as the camera takes a picture or a recording ends, as a pull down is far enough to refresh, and a firmer one as a recording starts or a post's menu opens. In the app only, where the phone lets a page do it (Android; an iPhone does not), and off for anyone who switches it off (Settings, "Appearance": `prosophic.haptics`, on this device).
- **A post's menu** (`src/components/post-menu.tsx`): the "…" beside Save and Share on a card, or a finger held still on the card for half a second (not on a picture or a video, which have their own taps; a computer's right click does it too). Save or take out of Saved posts, Copy link, Share to another app, Send in a message; someone else's post: Mute them, Report this post (its page, with the report form open: `?report=1`); one's own: Edit. On the app's cards the phone's own menu for a held link, and choosing words, are left out (`[data-hold-menu]` in `globals.css`); a post's page keeps both.
- **Undo** (`src/components/toasts.tsx`): a line at the foot of the screen after something that can be taken back, with "Undo" for five seconds: a post taken out of Saved posts, someone stopped following, someone muted, a repost of a clip taken back. The follow and mute buttons are still plain forms that work without JavaScript.
- **Placeholders while a screen comes** (`src/components/navigation-skeleton.tsx`): a link tapped, and if the screen has not come within 120 milliseconds, grey shapes of what is coming (cards, rows, a conversation, a profile, a post, a page of text; black for the clips and the camera; the map's space for Discover) stand in for the screen being left, until it comes. Done in the browser rather than with Next's `loading` files, which would send every page before it is ready, so that a missing page or one that needs a sign-in could no longer answer 404 or redirect.
- **Back with a swipe from the left edge, on an iPhone** (`src/components/swipe-back.tsx`): an app on an iPhone's home screen has no back gesture of its own. A finger from the very edge, moved 72 pixels to the right, goes back as the arrow does (`goBack`); an arrow comes in with it. Not on the main screens, nor from a map, the camera, a window or a field. Android has its own back gesture.
- **Pictures and videos that may upset** (`Post.sensitive`, `src/components/sensitive-cover.tsx`; the owner's list, 15 October 2026: "blurring sensitive content"): a post whose footage shows injury, violence or death says so ("It shows injury, violence or death", ticked in the editor or the camera as it is posted; or later by its author or a moderator, "Cover as upsetting" on its page: `setSensitive`, so a moderator can cover what they would otherwise take down). Its pictures and videos are then blurred under "This may be upsetting … Show" on cards, its page and in the clips (a covered video does not play), until the reader chooses to see them; and no picture of it goes with its link into other apps. Anyone may switch the covering off for themselves (Settings, "Privacy", "What you see": `User.coverSensitive`, on by default); someone not signed in always has it.
- **This device's text size and videos** (Settings, "Appearance": `src/components/device-settings.tsx`): text Small, Usual, Large or Larger (everything on the page is measured from it; `TEXT_BOOT` applies it before the page is drawn, `prosophic.text-size`), and "Play videos by themselves" (`src/components/autoplay.ts`, `prosophic.autoplay`): off, or where the phone asks pages to save data (its Data Saver), a video on Home's cards or in the clips waits to be tapped.
- **A QR code of one's profile** (on one's own profile, beside Share: drawn on the server from the profile's address) and **Invite friends** (the You screen: the share sheet, or the link to copy, with the app's address).
- **The name** (the wordmark) is the owner's lettering, `assets/wordmark-source.png`, made into `public/wordmark.png` by the same script, with two changes the owner asked for: the site's own logo is its P (as bold as it is in the 32-pixel tab icon, which is as bold as the letters), and the dot of the i is over the middle of its stem. It stands at the very foot of the website (`Wordmark` in `src/components/logo.tsx`), and in two parts it is the app's opening. Its pictures carry their version in their address (`src/lib/wordmark.ts`, written by the script), so browsers keep them for good (`next.config.ts`). Tests hold the logo, the dot and the parts to the whole (`tests/app.test.ts`).
- **The website is for looking around; signing in and everything a person does is in the app** (the owner's decision). In a browser tab the pages for acting (sign-in, the editor, messages, notifications, settings, feedback) say "This is in the Prosophic app", and the controls that act on public pages (Like, Reply, Follow, attach evidence) are not shown: `src/components/app-only.tsx`, `isAppOnly` in `src/lib/app.ts`, `data-acts` in `globals.css`. It is done in the page, because a server cannot tell the installed app from a browser tab at the same address: a rule of the product, not a lock (see `APP.md`).
- The website leads to the app with one "Get the app" button in its bar, on every page and at every width; on a computer that page shows a code to scan with the phone.
- **Home says each thing once.** Its tabs are Breaking, Most corroborated and (in the app) Following. Discover and Clips are places of their own, in the menu and in the app's tabs, so they are not Home tabs as well; a person's own place leads the Discover page. No line under the tabs explains them: how ranking works is on "How it works".
- A phone will only offer to install it from an `https://` address, so this starts working for real once the site is online.

## The sign-in page

Laid out the way people know from other sites: on a wide screen the logo, a line about what the site is and what is on it today on the left, and the form on the right, with "Create new account" under it; on a phone the form comes first. There is no bar above it, and the policy links are at the bottom. What appears beside the form is real: current headlines the News page holds and photos members posted. With neither, nothing is shown there.

## Setting up a new account

Five short steps after the first sign-in (`src/lib/onboarding.ts`, `src/app/welcome/`), the first required and the rest skippable; whoever leaves part-way picks up again from Home ("Finish setting up").

1. **Your name**: the username (a pseudonym is fine), an optional display name, and agreeing to the Terms.
2. **Your profile**: a picture (saved as it is chosen, stripped of its hidden details like any upload), a line about yourself, and who can send you private messages.
3. **Your topics**: the news topics to see first, tapped like Reddit's or X's, each with its emoji (`src/components/topic-choices.tsx`; the topics and their emojis are in `src/lib/news/topics.ts`). The News page then shows them right after Top stories. They can be changed in Settings ("News topics"). They are kept as follows of topics (`src/lib/interests.ts`, in the Topic and Follow tables the closed Debate section used to fill), so they are in "Download your data" and go with the account.
4. **Your place**: Discover opens on it.
5. **Follow**: places and reporters that really have posts.

"How Prosophic works" and "Staying safe" used to be steps of their own; they said what How it works already says, and the one choice in them (who can message you) is now on the profile step. An old link to either goes to the profile step.

## Terms, privacy and cookies

- **The pages.** `/terms`, `/privacy` and `/cookies`, linked from the bottom of every page. They are written to describe what the software does, statement by statement, and several of their numbers are read from the code (how long a session lasts, how long a sign-in link works, when an unposted upload is deleted, the four removal reasons).
- **The facts they quote** are in `src/lib/site.ts`: the contact address, the operator's country, `GOVERNING_STATE`, `DATA_LOCATION`, and `TERMS_VERSION` (the date the documents took effect). **Before the site goes live, set `GOVERNING_STATE` and `DATA_LOCATION`, make sure the contact address is a mailbox someone reads, and have the three documents read by a lawyer.** They are careful drafts, not legal advice.
- **Agreeing.** The sign-in page says that signing in means agreeing to the Terms and the Privacy Policy. Choosing a username, the first time, needs a ticked box, and the account records which version was agreed to and when.
- **The notice about cookies** (`src/components/cookie-notice.tsx`) is shown once to each new visitor, at the bottom of the page, with one button. It does not offer "accept" and "reject", because the only cookies are the ones that sign a person in: a visitor who only reads gets no cookie at all (a browser test checks this). If the site ever uses an optional cookie, a real choice belongs there.
- **Deleting an account.** From the person's own profile, after typing their username; or by the operator with `npm run account:delete`. It removes the person and what they made (`src/lib/account.ts`), including their files in storage, and re-rates other people's claims that lose evidence.
- **The hourly tidy-up** (`src/lib/housekeeping.ts`, run by the background worker) deletes expired sessions, expired sign-in links, and files uploaded but never posted.

## Moderation

Four reasons a post can be removed, and no others: illegal content, doxxing, a credible threat, spam. The removal reason is an enum with those four values, so the software cannot record a removal for a viewpoint. A removed post leaves a notice naming the rule. Moderators (role `MODERATOR` or `ADMIN`, set with `npm run account:role`) work from `/moderation`; every decision needs a written reason, which is published on `/flags`. The rules are on `/rules`.

## The admin portal

A program of its own for the person who runs Prosophic: to see what is on the site and moderate it, on this computer only (the owner asked for it on 10 October 2026: "a separate admin portal not linked to the website or webapp"). It is in `admin/`, apart from the site: nothing on the website or in the app links to it, and prosophic.com cannot reach it.

- **Opening it**: double-click `scripts/admin.cmd` (it starts the portal in a window of its own and opens it in the browser), or `npm run admin` and open the link it prints. Closing that window stops it. It runs on the same computer as the live site and works on the live site's database and uploads (`.env.production.local`, then `.env`), so what is done in it is done on the live site.
- **What it shows**: an overview (how many people, posts, clips, replies, flags waiting and new feedback; whether the live site answers on this computer and from the internet; the database; background work that failed), the flags waiting and those decided, every post (search, replies, clips, what was taken down or deleted) with its pictures and videos, claims, evidence, earlier wordings and flags, every person (email address included: the Privacy Policy says the person who runs Prosophic can see it), and the feedback.
- **What it does**: decides flags; takes a post down for one of the four reasons, with a public reason, even if nobody flagged it (it goes on the record as a flag raised and upheld by the administrator); puts a post taken down by mistake back up (its author is told); makes someone a member, a moderator or an administrator (never removing the last administrator); signs someone out everywhere; deletes an account, after its username is typed; marks feedback as dealt with or deletes it. Decisions go through the site's own code (`src/lib/moderation.ts`, `src/lib/account.ts`, `src/lib/feedback.ts`), so they are recorded, made public and told to the people they concern exactly as on the site. It acts as the first administrator account (`ADMIN_USERNAME` names another).
- **What it never shows**: a private message. Only one someone in its conversation reported, and only that message, as the Privacy Policy promises; a photo in an unreported conversation is not served either.
- **Who can get in** (`admin/security.ts`): it listens only at 127.0.0.1 (port 3300, `ADMIN_PORT`), and answers only requests addressed to 127.0.0.1 or localhost. It opens with a long random key, made on its first start and kept in `.admin-key` (never committed): the printed link carries it once, the browser keeps a cookie, and the key leaves the address. Forms are taken only from its own pages (the cookie is SameSite=Strict, each form carries a token made from the key, and another site's Origin is refused). Its pages allow no script at all, and everything from the database is escaped (`admin/html.ts`). Deleting `.admin-key` makes a new key: old links and cookies stop working.
- Tests: `tests/admin.test.ts`.

## Background work

Fact-checks run from a queue in the database (`Job` table, `src/lib/jobs/`). The same work is never queued twice, a failed job is retried with a growing delay up to five times, and a job left running by a worker that died is handed back. By default the web server runs the worker loop itself, which suits one machine. With more than one web instance, set `WORKER_IN_APP=0` and run `npm run worker` once.

## Uploads

`src/lib/storage/` is one small interface with two implementations: a local folder and S3-compatible storage. Files are served through `/media/[id]`, which checks that the file belongs to a published post (or to the person asking), supports range requests for video, and sends headers that stop an uploaded document from running scripts.

## Sign in with Apple

"Continue with Apple" is built and appears on the sign-in page once the site has been given what Apple needs (`src/lib/apple.ts`, `src/auth.ts`). Until then it is not shown: the page offers only what works.

- **What it takes** (the owner's, at developer.apple.com; an Apple Developer account is US$99 a year):
  1. An **App ID** with "Sign in with Apple" switched on (Identifiers, App IDs).
  2. A **Services ID**, for example `com.prosophic.signin`, with "Sign in with Apple" configured: domain `prosophic.com`, return address `https://prosophic.com/api/auth/callback/apple`. This is `AUTH_APPLE_ID`.
  3. A **key** with "Sign in with Apple" switched on (Keys). Apple lets it be downloaded once, as a `.p8` file: keep it somewhere safe and outside this folder. Its ID is `AUTH_APPLE_KEY_ID`; the file's path (or its text) is `AUTH_APPLE_KEY`.
  4. The **Team ID** (Membership details): `AUTH_APPLE_TEAM_ID`.
  Put the four in `.env.production.local`, then `npm run live:build` and `npm run live:restart`.
- **No secret to renew.** Apple gives a site no fixed secret: the site signs a short-lived token with that key. It is made here when needed and made again every month, so nothing runs out.
- **Only the email address is asked for**, not the person's name. With Apple's "Hide My Email" the site gets the private address Apple makes, and nothing else. Someone who already has an account under the same address (from an emailed link or Google) reaches that same account.
- **It works only over https, at an address registered with Apple**: it cannot be tried on `localhost`. What the site asks Apple for has been checked (the right address, `scope=email`, the answer posted back); a whole sign-in through Apple has not been run, because there are no Apple credentials yet.
- Apple posts its answer back from apple.com, so the three short-lived cookies that tie the answer to the sign-in are marked to be sent with it (`sameSite: none`). The session cookie is not.

## Putting it online

**The site is online at https://prosophic.com** (since 4 October 2026). It cannot run on Cloudflare Workers or Pages: it needs a real Node server with a disk (SQLite, ffmpeg, sharp, the Content Credentials library, background jobs). What is set up is the simplest thing that works: the site runs on the owner's own computer, and a Cloudflare Tunnel brings prosophic.com to it.

- **The live copy** runs from this same folder, beside the development site, with its own database (`live.db`), its own uploads (`storage-live/`), its own build (`.next-live/`) and its own port (3200), answering only this computer itself. Its settings are `.env` with `.env.production.local` on top (`DATABASE_URL`, `AUTH_URL="https://prosophic.com"`, `STORAGE_LOCAL_DIR`). None of those files is committed.
- **The tunnel** is `prosophic-live` (`cloudflared`, configured in `~/.cloudflared/config.yml` on that computer): `prosophic.com` and `www.prosophic.com` go to `http://127.0.0.1:3200`. Both names are proxied CNAME records in Cloudflare pointing at the tunnel.
- **To put a change online**: `npm run live:build` (it builds beside the running site, which carries on meanwhile, and brings the live database up to date), then `npm run live:restart` (a few seconds offline while the new build takes the old one's place).
- **Commands**: `npm run live:status` (is it running, and what does prosophic.com answer), `live:up` (start whatever is not running), `live:restart`, `live:down` (stop the site and the tunnel: prosophic.com then shows Cloudflare's error page). What they say goes to `live.log` and `tunnel.log`.
- **After a restart of the computer** the site and the tunnel start by themselves when the owner logs in: a Windows scheduled task, "Prosophic live site", runs `scripts/live-windows.ps1` with no window. Until someone logs in, the site is offline.
- **One address.** The site lives at the bare name: `www.` is sent to it (`next.config.ts`), since a sign-in at one name is not a sign-in at the other, and the bare name is the one registered with Google.
- **Signing in**: Google works. Signing in by emailed link needs a mail service (`EMAIL_SERVER_*` in `.env.production.local`); until there is one the live sign-in page does not offer it.
- **Sent with every page** (`next.config.ts`): no framing by other sites, no guessing of file types, a short referrer, no camera or microphone, and https only.
- **What this is good for**: showing the site, testing it on a real phone, a first handful of people. It is online only while that computer is on, awake and logged in, on a home connection, with 3.7 GB of memory. Through Cloudflare's free plan an upload can be at most 100 MB, whatever the site itself allows. For a public launch, move the same three things (the build, `live.db`, `storage-live/`) to a rented server, keep Cloudflare in front, and consider Postgres (below) and S3-compatible storage such as Cloudflare R2.
- **Before telling people about it**: a mail service, the two facts the policies still lack (governing state, where the servers are), a real certificate for signing Content Credentials, and backups of `live.db` and `storage-live/`.

## Postgres

SQLite is for development. For production:

1. In `prisma/schema.prisma`, change `provider = "sqlite"` to `provider = "postgresql"`.
2. Install `@prisma/adapter-pg` and use it in `src/lib/db.ts` in place of the SQLite adapter.
3. Set `DATABASE_URL` to the Postgres address.
4. Delete `prisma/migrations` and run `npx prisma migrate dev --name init` against an empty Postgres database (SQLite migrations do not carry over).

The schema uses no SQLite-only types, and the queries use nothing database-specific.

## Where things are

```
prisma/schema.prisma        the data model
prisma/seed.ts              fictional demo data
src/app/                    pages: / (feeds), /clips, /capture, /news, /post/[id], /new, /discover, /discover/[place],
                            /u/[username], /how-it-works, /rules, /flags, /moderation, sign-in,
                            /terms, /privacy, /cookies, /messages, /messages/[id], /messages/new
src/app/actions.ts          everything a signed-in person can do, as server functions
src/components/             the composer, the claim panel and Breakdown, badges, cards
src/lib/independence.ts     which sources count as one
src/lib/claims/             badge rules; refreshing badges and scores
src/lib/ranking.ts          the ranking formula
src/lib/factcheck/          the fact-check pipeline
src/lib/news/               the News page: sources, outlet lean, story matching, AI scoring
src/lib/media/              upload processing, face blur in video, Content Credentials
src/lib/outbox/             reports written with no connection: kept on the device, sent once
src/lib/posts/              creating posts; the feed and post queries
src/lib/moderation.ts       flags and removals
src/lib/messages.ts         private messages: who may write to whom, sharing, blocking
src/lib/site.ts             who runs the site, and the facts the policy pages quote
src/lib/account.ts          deleting an account; src/lib/housekeeping.ts: what is deleted on a schedule
tests/                      unit and integration tests
e2e/                        browser tests
```

## Known limits

- A photo whose faces are blurred loses its camera's Content Credentials: the blurring happens in the browser, which re-makes the picture before it is sent. Safety comes before the proof. A video keeps its record, because it is blurred on the server after its credentials were read.
- The site's own signature is only as good as its certificate. With the development certificate it shows a file is unchanged since Prosophic published it, not that Prosophic is who signed it.
- Face-blur boxes are drawn by hand unless the browser can detect faces. In a video, a box stays where it is drawn for the whole video: nothing follows a face that moves, so the reporter must check the video through (the preview shows exactly what will be blurred). Blurring a video re-encodes it on the server, which takes time and processing; one video at a time, up to 3 minutes.
- The analysis reads text. It cannot view photos, video or PDFs; it says so in the Breakdown.
- Which outlets share an owner, and which reports repeat one original, is data in `SourceGroup`. There is no screen for maintaining it yet.
- A post's score is the average of its marked claims, so leaving a weak sentence unmarked avoids its penalty. The analysis does not yet look for unmarked claims.
- Uploads are processed in memory during the request. Large videos need a machine with memory to match.
- Not yet exercised against the real thing: the S3 storage driver, sending mail, the Anthropic provider (Groq has been run end to end), and Postgres. Google sign-in has been checked as far as Google's own account page (the keys and both return addresses are accepted); no test signs in with a Google account.
- The app (see `APP.md`) has been checked in a desktop browser: the manifest, the icons, the service worker and the offline page. Installing it on a phone needs the site online over `https://`; that, and the Install button itself, have not been tried on a real phone. It has no notifications yet. With no connection it can write and keep a report (the outbox), and shows nothing else: no feeds, no posts, no messages are kept on a device.
- The map's pictures come from OpenStreetMap's public tile server, through this site. That is fine for a small site; with real traffic, OpenStreetMap's rules ask for a tile provider of your own (several are paid, some free at low volume) or self-hosted tiles: change the address in `src/lib/places/tiles.ts`.
- Messages are not end-to-end encrypted. Only photos can be sent in a message (not video or documents).
- New messages arrive by the page asking again every few seconds, not instantly.
- The Terms, Privacy Policy and Cookie Policy have not been reviewed by a lawyer, and two facts in them are still to be set (`GOVERNING_STATE`, `DATA_LOCATION` in `src/lib/site.ts`).
- There is no way yet to download a copy of your own data from the site; the Privacy Policy says to ask by email.
- When the Terms change, people are not asked to agree again: the new date is shown on the page, and each account keeps the version it agreed to.
- The outlet lean table and the list of feeds are in code (`src/lib/news/lean.ts`, `feeds.ts`); changing them is an edit and a deploy.
- After changing `prisma/schema.prisma`, restart `npm run dev`: the background worker keeps running the code it started with.
