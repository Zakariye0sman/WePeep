# Prosophic as an app

This is the plan for getting Prosophic onto phones as an app, and what has been built so far.

## For phones, for now

The owner's decision (3 October 2026): the app is mobile first, and for now mobile only. There is no laptop or tablet
layout of it, and none is to be built until that changes.

- The app has one layout: a phone's, with tabs along the bottom.
- "Get the app" offers it on phones, with steps for Android and iPhone. On a computer the page says the app is made
  for phones and offers nothing.
- A browser on a computer can still install any site that has a manifest, and nothing stops that. Opened that way,
  the app's window takes a phone's shape (once, when it opens), so what is seen is the phone's layout. That is also how
  the owner looks at the app before the site is online.

## The website is for looking around; the app is where people act

The owner's decisions (4 October 2026): Prosophic is made for the phone, the website is the way to it, and on the website people only look around. Signing in, and everything a person does, is in the app.

| | On the website (a browser tab) | In the installed app |
|---|---|---|
| Reading: the feeds, Clips, News, Discover, a post and its evidence, profiles, search, how it works, the rules, the policies | Yes | Yes |
| Signing in, creating an account | No: the page says it is in the app | Yes |
| Reporting, replying, challenging a claim, attaching evidence, liking, following | No: the controls are not shown | Yes |
| Messages, notifications, settings, feedback, reports saved on the device | No: the page says it is in the app | Yes |
| The top bar | Logo, the places, light or dark, search, "Get the app" | Logo or back arrow, search, notifications, messages, "You" or "Sign in" |

How it is done, and its limit:

- The app and the website are the same pages at the same address, and a server cannot tell which of the two asked for a page. Only the page knows whether it is running as the installed app (`APP_BOOT` puts `data-app` on `<html>`). So this is done in the page, by CSS (`src/components/shell/app-only.tsx`): a part of the site that is for acting (`isAppOnly` in `src/lib/site/app.ts`) is shown in the app and replaced on the website by "This is in the Prosophic app" with "Get the app"; a control that acts on a page anyone may read carries `data-acts` and is not shown on the website.
- That makes it a rule of the product, not a lock. Someone who knows how could still make a browser tab pass for the app. The server's own checks (who may post, who may read a conversation) are unchanged and do not depend on it.
- On Android and on a computer the installed app and the browser share their sign-in, so someone signed in in the app who opens prosophic.com in the browser is signed in there too, and still sees nothing to act with.
- **"Get the app" is said once on a page**: a button in the website's bar, after the search icon, at every width. (A line across the top of every page, and a link at the foot, used to say it too; the owner found the repeats unnecessary, and they are gone.)
- **On a computer**, "Get the app" shows a code to scan with the phone's camera (`phoneAddress` in `src/lib/site/app.ts`), once the site has a real `https://` address.
- The owner, on a computer: install the site as an app from the browser's menu (Edge: Apps, Install this site as an app) to sign in, moderate and read feedback.

## The approach

Prosophic's app is the website itself, installed. A phone or a computer can install a website that says how (an "installable web app"): it gets its own icon, opens full screen in its own window, and keeps the person signed in. Nothing is rewritten, so the app and the site can never drift apart, and every fix reaches both at once.

The other route, a separate app written for phones (React Native or similar), would mean building and maintaining everything twice, and a new set of screens for every feature. It is worth it only if the app must do things a website cannot. Nothing on Prosophic's list does yet.

## Stages

| Stage | What | Status |
|---|---|---|
| 1 | **Installable app that looks like one.** Icon, own window, an app's tabs and top bar, shortcuts, "share to Prosophic", an offline page, a "Get the app" page. | **Built.** Works once the site is online at an `https://` address (and on `localhost` for testing). |
| 1b | **Reporting with no connection.** A report written offline is kept on the phone and published when the connection returns; the "You're offline" page has a form to write one. | **Built** (see "Reporting with no connection" below). Checked in a desktop browser with its network switched off; not yet on a real phone. |
| 2 | **Notifications on the phone** (a reply, a challenge to your claim, a new message) even when the app is closed, and the number of things waiting on the app's icon. | **Built** (15 October 2026): Settings, "Notifications on this phone" (`src/lib/notifications/push.ts`, `public/sw.js`, `docs/features/messages-and-notifications.md`, "Notifications on the phone"). Sent through the phone browser's own push service, sealed; a message's words never go. On an iPhone it works for the app on the home screen (iOS 16.4 and later). Not yet seen on a real phone. |
| 3 | **Google Play (Android).** The installed app, packaged for the store. | Not started. Needs the site online, a Google Play developer account (a one-off US$25), and a signing key. This site's side is ready (see "Android" below). |
| 4 | **App Store (iPhone).** A thin app around the site. | Not started. Needs an Apple developer account (US$99 a year) and a Mac, or a cloud build service, to build it. Apple can refuse apps that are only a website, so this comes after stage 2: notifications are what make it more than one. |

Until stage 4, iPhone users install it from Safari: Share, then Add to Home Screen. The "Get the app" page says how.

## What is built (stage 1)

### It looks like an app, not like a website in a window

The owner's rule: someone who installs the app must get an app. So, opened as the installed app, Prosophic is laid out
differently from the website, from the same pages:

| | In a browser (the website) | As the installed app |
|---|---|---|
| Getting around | A row of links under the logo | Tabs along the bottom: Home, Clips, a round "Report" button (the camera), News, Discover. (Clips took Debate's place when that section was closed on 8 October 2026; Clips and News changed places, and Local became Discover, on 14 October 2026.) |
| The top bar | Logo, links, light-or-dark, search, notifications, messages, Report, account menu | Logo (or a back arrow on any screen that is not a tab), the screen's name (none on Home: the logo alone), search, notifications, messages, "You" |
| The foot of the page | Links to how it works, the rules, the policies | Nothing: those are on the "You" screen |
| Your account | A drop-down menu | The "You" screen (`/you`): profile, Settings, messages, notifications, light or dark, about, the policies, sign out |

How it is done:

- **Knowing which it is** (`APP_BOOT` in `src/lib/site/app.ts`): a few lines that run before the page is drawn put `data-app`
  on `<html>` when the page is running as an installed app (the browser's `display-mode`, or what an iPhone reports for
  a page opened from the home screen).
- **Everything else is CSS**: the `app:` variant in `src/app/globals.css` (`app:hidden`, `app:flex`, ...). The same HTML
  is sent either way, so nothing flashes or jumps, and there is one set of pages to maintain.
- **The pieces** are in `src/components/shell/app-shell.tsx` (the tabs, the bar's title, logo-or-back-arrow), the header
  (`site-header.tsx`), and `src/app/you/page.tsx`.
- The colour a phone puts around the app (the status bar) follows the look: cream, or near-black in the dark look.

Not done yet: an iPhone shows a plain screen while the app starts (it wants a start-up picture for each screen size),
and on the main screens the screen's name is shown twice, in the bar and as the page's heading.

### It opens straight on Home

There is no introduction to go through in front of the app. There was one (five short animated screens on the first
opening); the owner took it out on 4 October 2026. The app shows its name for a moment as it opens (the opening, since
10 October 2026), then Home (not the camera: the owner, 14 October 2026). A new account sets up its profile, its news topics and its place in the steps after signing up (`docs/features/accounts-and-settings.md`,
"Setting up a new account"), which move a little: each step rises into place, and the line at the top fills as far as
the step you are on (`globals.css`, under "Movement"; still for a device set to reduce motion).

### The camera

The owner's flow (8 October 2026): open the camera, take a picture or record, Post; the clip is sent in the background while the feed of clips sweeps in. The round button opens it, and Post hands the clip to the outbox and goes to `/clips`. The app opened on the camera from 8 October; on 14 October the owner said "it shouldnt be camera first", so the manifest's `start_url` is Home (`/`) again. Someone not signed in who opens the camera is asked to sign in when they go to record. After the owner's first try on a phone the same day: the camera opens facing the person, two taps on the picture turn it round, and two fingers zoom. On 14 October 2026: a tap takes a picture, a hold records, and a finger moved off while holding leaves it recording until a tap; up to two minutes, never shown, with a clock at the top while it records; a flash button (the camera's own light where it has one, the screen lit white for the front camera). Beside each clip in the feed: like, comments (a panel from the side), repost and report. See `docs/features/clips-and-camera.md`.

### The rest

- **The manifest** (`src/app/manifest.ts`, served at `/manifest.webmanifest`): the name, the icons, the cream background while it opens, that it opens in its own window, four shortcuts (Report, News, Discover, Messages), and the share target.
- **The logo and the icons**: the owner's artwork is `assets/logo-source.png` (a green P that grows like a shoot, on cream). `scripts/make-icons.ts` cuts the logo out of its background and makes every picture of it, in two forms. The **icon** is the logo inside a rounded square (the owner's decision, 4 October 2026), wherever a device shows the site or the app as a tile: white for the browser tab (`src/app/favicon.ico`, `src/app/icon.png`); the app's own cream for an iPhone's home screen (`src/app/apple-icon.png`) and the app itself (`public/icons/`), since 14 October 2026, when the owner asked for the icon to be the colour of the app, dark when the app is dark. The cream is also the colour of the screen the phone shows while the app opens (the manifest's `background_color`), so that screen shows the logo alone, and the app's own opening carries on from it with the same logo. An installed web app cannot have a dark icon: the phone keeps the icon it was installed with, and a manifest can name none for dark mode. The store apps can: `assets/app-icons/dark-1024.png` is the iPhone's dark icon (iOS 18 shows it when the phone is in dark mode) beside `light-1024.png`, and Android's themed icons (drawn in the phone's own colours, dark when it is dark) use `public/icons/monochrome-512.png`, which the manifest names too. The **logo** on the pages is the mark alone: `public/logo.png`, `public/logo-512.png`, and the copy inside the offline page. To change the logo, replace that one file and run `npx tsx scripts/make-icons.ts`.
- **Share to Prosophic** (Android): "Share" in a browser or a news app offers Prosophic, and the link opens in a new post about that story (`sharedStory` in `src/lib/site/app.ts`, read by `/new`). It is the same path the News page's "Discuss this story" uses.
- **The offline page** (`public/offline.html`, shown by `public/sw.js`): with no connection, the app shows "You're offline", offers a form to write a report, and carries on when the connection returns.
- **Get the app** (`/app`, linked from the footer): on a phone, an Install button where the browser offers one, and steps for Android and iPhone; on anything else, a line saying the app is made for phones.
- **Fitting a phone's screen**: the page reaches the screen's edges and keeps clear of a notch and the bar at the bottom (`viewportFit` in `src/app/layout.tsx`, the `env(safe-area-inset-*)` padding in `globals.css`). The back arrow at the top of each page stands in for the browser's back button, which an installed app does not have.

### What the service worker does, and does not

A service worker is a small program the browser keeps for a site. Prosophic's does one thing: it shows the offline page when a page cannot be fetched.

It stores **nothing else**: no pages, no messages, no pictures. What people read here can be private (messages) or taken down later (posts), so none of it is kept on a device by this program. The cost is that nothing can be read offline. That is deliberate. If offline reading is wanted later, it must be limited to public pages, and must forget a post that has been removed.

### Reporting with no connection

Reading needs a connection; reporting does not. A reporter's own unsent work is the one thing kept on the device, by the pages themselves (the outbox, `src/lib/outbox/`), not by the service worker:

| Where the reporter is | What happens with no connection |
|---|---|
| In the editor (`/new`), already open | A file that cannot be sent is kept on the phone. On Publish the report is kept too, and the screen says "Saved on this device". It is published by itself when the connection returns. |
| Opening the app with no connection | The "You're offline" screen has a short form: headline, what happened, where, files. It is saved on the phone as a draft. Back online, a line at the top says it is waiting; the reporter opens it in the editor, blurs any faces, marks its claims and publishes. A draft is never published by itself. |

- **Published once**, however many times the phone has to try: each report carries an identifier made on the phone, and the site gives back the report already published when it sees the identifier again.
- **"On this device"** (`/outbox`, and on the You screen): what is waiting, with Send now, Open in the editor and Delete.
- **Only while the app is open.** It is sent when the app is opened, when the connection returns, and every 20 seconds in between. Nothing sends it while the app is closed: sending in the background is offered only by some Android browsers and by no iPhone, and would have to live in the service worker. It can be added for Android later.
- Until it is sent, a report and its files are on the phone and nowhere else. Deleting the app, or clearing its data, deletes them.

## Getting into the stores

Checked against the stores' rules on 3 October 2026. They change: check again before starting.

The app in either store is the site, so the site has to be there whenever someone opens the app. It is online at
https://prosophic.com since 4 October 2026, but from the owner's computer: while that computer is off, asleep or
restarting, the app does not work, and the stores' reviewers try it at any hour. Before either store (checked again
on 10 October 2026):

- **A server that is always on**, in place of the owner's computer (a monthly cost: the owner's decision).
- **A mail service**, so that emailed sign-in links are really sent (today only Google sign-in works).
- **A way in for the reviewers**: both stores ask for a ready account that shows everything behind sign-in. Sign-in
  here has no password (an emailed link, Google or Apple), so a review account, and a way for a reviewer to use it,
  has to be made.
- **A blocked person's posts out of the feeds of whoever blocked them.** Blocking (from a profile, a conversation or
  Settings) stops that person's messages and replies, but their posts still show; Apple's reviewers look for this
  under their rule for apps where people post (1.2).
- **The two facts the policies still lack**: the governing state, and where the servers are.
- **If there are ads in the apps**: each store has its own rules for them (Google's for ads in an app, AdMob or ads
  in a web page shown by an app; on an iPhone, Apple's permission prompt before anything tracks a person across apps),
  and the store forms must declare what the ad service collects.

### Google Play (stage 3)

Google Play accepts an installed web app as it is, packaged as a "Trusted Web Activity". The package is generated from
the manifest, not written by hand.

1. **A Google Play developer account** (the owner's, a one-off US$25, with proof of identity).
   - A new *personal* account must first run a closed test with at least 12 testers, opted in for 14 days running,
     before it may publish to everyone. If the count drops below 12 the 14 days start again. An *organisation* account
     is not held to this, but needs a registered business.
2. **The package.** Generate an Android App Bundle (`.aab`) from `https://<the site>/manifest.webmanifest` with
   PWABuilder.com (it builds in the cloud: nothing to install on this PC) or Google's Bubblewrap. Package name
   `com.prosophic.app`. Keep the signing key safe: it is needed for every update.
3. **Tell this site about the app**, so Android shows it with no browser bar. Set two settings where the site is hosted:
   - `ANDROID_APP_PACKAGE`: the package name.
   - `ANDROID_APP_SHA256`: the signing key's SHA-256 fingerprint (several, separated by commas: Google Play re-signs
     the app with a key of its own, shown in the Play Console under App integrity, and both must be listed).
   The site then answers at `/.well-known/assetlinks.json` (`assetLinks` in `src/lib/site/app.ts`). Until both are set it
   answers with an empty list.
4. **The store page**: name, short and full description, the 512 icon (`public/icons/icon-512.png`), a 1024 by 500
   picture for the top of the page, at least two phone screenshots, the Privacy Policy's address, a content rating,
   and the "data safety" form (what is collected: an email address, what people post; nothing sold; and, once there are ads, what the ad
   service collects).
5. **What Google asks of an app where people post**, and where Prosophic has it:
   - reporting what someone posted: flags on posts and analyses, "Report" on a message;
   - blocking a person: from a conversation (there is no block that hides someone's posts: a likely question);
   - deleting your account inside the app, and a web address for asking: Settings, and the Privacy Policy.
6. Closed test (step 1), then apply for production, then Google's review.

### The App Store (stage 4)

Apple takes no installed web apps. It needs a real app built with Apple's tools that shows the site inside it, and
it turns away apps that are only that.

1. **An Apple Developer account** (the owner's, US$99 a year).
2. **A Mac, or a cloud service that builds on one.** The app is built and sent to Apple with Xcode, which runs only on a
   Mac. This PC cannot do it.
3. **A wrapper app** (Capacitor is the usual tool): a small project, kept in this repository, that opens the site,
   with the phone's own texts asking for the camera, the microphone, photos and the position (Apple requires them),
   and a file on the site (`/.well-known/apple-app-site-association`) so that a prosophic.com link opens the app.
   Notifications there come through Apple's own service (an iPhone app cannot use the website's).
4. **What has to be built first, or Apple will refuse it:**
   - *More than a website* (their rule 4.2). Notifications on the phone (stage 2) are the usual answer, with the
     camera for reports and sharing into the app.
   - *Sign in with Apple* (their rule 4.8): **built**, and switched on by four settings once there is an Apple
     Developer account (`docs/features/accounts-and-settings.md`, "Sign in with Apple"). It is needed because Google sign-in is offered: an app that offers another company's
     sign-in must also offer one that keeps the email address private. The alternative is to leave Google out of the
     iPhone app.
   - *Google sign-in itself* does not work inside such an app as it stands: Google refuses to sign people in from a
     page embedded in an app. It needs the phone's own sign-in sheet.
   - Reporting, blocking and deleting your account, as for Google.
5. The store page (screenshots at Apple's sizes, a support address, the privacy answers, the age-rating questions,
   and the export question: only the ordinary encryption of https, which is exempt), a test through TestFlight, then
   Apple's review. Afterwards: the yearly fee, and a new build whenever Apple requires a newer Xcode.

Until then, iPhone users add the app from Safari: Share, then Add to Home Screen. That needs only the hosting.

## Checking it

- `tests/app.test.ts`: the manifest's icons exist at the sizes it says, a shared link becomes the story of a new post, the offline page needs no other file, the service worker keeps only that page; the scripts that run before the page is drawn work and come from files the server can read; which tab is lit, where the back arrow shows, and what the top bar is called.
- `e2e/app.spec.ts`: in a real browser, every page links the manifest, the service worker starts, and going offline shows the offline page; opened as the installed app the tabs and the app's top bar are there and the website's links and footer are not, signed in and signed out; a chosen dark look survives a reload.
- `tests/outbox.test.ts` and `e2e/outbox.spec.ts`: a post sent twice is published once; only its writer's session sends it; a draft from the offline page is never sent by itself. In a real browser with its network switched off: a report published from the editor is kept with its photo and published when the network returns, and one written on the offline page waits, survives the connection flickering back, and is finished in the editor.
- A test browser cannot be put into a real installed window, so those tests tell the page what an iPhone would (`navigator.standalone`). The page answers to both the same way.
- By hand, once the site is online: open it on a phone and install it from `/app`.
