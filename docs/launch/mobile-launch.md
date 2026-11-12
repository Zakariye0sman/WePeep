# Launching WePeep on iOS and Android

Written 8 November 2026 for the owner. Nothing in section 4 is built yet: it waits for the owner's approval.

## 1. Are we ready for a public launch?

**No.** The app itself is far along, but these must be done first, roughly in this order.

| # | Blocker | What it takes | Who |
| --- | --- | --- | --- |
| 1 | **Nobody can sign in on a public site.** Sign-in is by emailed link, and the live settings have no mail server (`EMAIL_SERVER_HOST` is empty). | An email provider (Postmark, Resend or Amazon SES), its SMTP settings in `.env.production.local`, and SPF/DKIM records on the domain. | Owner (account), then Claude |
| 2 | **The app runs on the owner's PC**, which has 3.7 GB of memory; prosophic.com shows a coming-soon page. | A host that runs the Next.js server and the background worker (for example Railway, Render or Fly.io, 2 GB or more). | Owner (account), then Claude |
| 3 | **The database is still on the PC.** Supabase is reachable (checked 8 November: Postgres 17, empty), but the move was not run: Claude Code's safety check refuses it as a production change. | The owner runs `npm run db:supabase -- move`, then `npm run live:build` and `npm run live:restart`. | Owner |
| 4 | **The name and the address differ** (WePeep at prosophic.com). Passkeys belong to an address: changing it after launch makes everyone add theirs again. | Decide the address before launch: buy a WePeep domain, or keep prosophic.com and say on the site how the two relate. | Owner |
| 5 | **Legal review.** Terms, Privacy and Cookie policies; teen accounts (Minnesota HF 4138 questions in `docs/features/teens.md`); publishing authority-request counts. | A lawyer. | Owner |
| 6 | **Removal reasons must grow.** US law requires reporting child sexual abuse material to NCMEC; non-consensual intimate images and copyright (a registered DMCA agent) need their own routes. | New reasons and moderator queues, worded so the list is not a hard limit of four. | Claude, after approval |
| 7 | **C2PA signing uses a development certificate.** | A certificate from a C2PA trust-list authority (section 5). | Owner (purchase) |
| 8 | **Push notifications were never tried on a real phone.** | One test on an iPhone and an Android phone. | Owner + Claude |
| 9 | **Store apps do not exist yet.** The app is the website installed on a phone. | Section 3 and 4. | Claude, after approval |
| 10 | **Spanish is partial**: Help, the policies, push texts, the wellbeing pop-ups and server error messages are still English. | Translation, and a lawyer's look at translated policies. | Claude (+ lawyer) |

Accounts the owner needs: Apple Developer Program ($99 a year), Google Play Console ($25 once), and, for an organisation account, a D-U-N-S number. iOS apps must be built on a Mac; this PC is Windows, so the iOS build runs on a cloud Mac (GitHub's macOS runners or Codemagic).

## 2. How the native apps should be built

| Way | What it means | Verdict |
| --- | --- | --- |
| React Native / Expo | Every screen written again in React Native. Two codebases to keep in step. | No: months of work, and every change twice. |
| Fully native (Swift and Kotlin) | Three codebases (web, iOS, Android). | No, for a solo owner. |
| **Capacitor** | The existing web app inside a native shell, with native plugins (Swift and Kotlin) for what a browser cannot do: the camera, hardware-backed keys, C2PA signing, App Attest and Play Integrity, background uploads, push. | **Recommended.** One codebase for the screens; native code only where it earns its place. |

What it means for this feature: everything that must be trusted happens in the native plugins (capture, hashing, signing, attestation, background upload); the web screens only ask for it and show the result. The website keeps working as now: it reads and shows credentials, signs on the server, and says that full capture proof needs the app.

Apple's guideline 4.2 rejects apps that are "just a website". The native camera, on-device signing, attestation, background upload and push are real native functions, which is the usual answer to it; it is still the main review risk, and the review notes should say what the native layer does.

## 3. The C2PA libraries

- **iOS: `c2pa-ios`**, the Content Authenticity Initiative's Swift package over `c2pa-rs`.
- **Android: `c2pa-android`**, their Kotlin library over `c2pa-rs`.
- **Server: `@contentauth/c2pa-node`**, already in use for reading, checking and signing uploads.
- **Fallback:** `c2pa-rs` directly (through UniFFI) where a mobile SDK lacks something below.

To confirm against the current releases before building (Claude will check each and report back):
1. A **callback signer**, so the signature can be made by a key that never leaves the Secure Enclave or Android Keystore. Both hardware stores make P-256 keys, so signing is ES256, which C2PA allows.
2. **Formats:** JPEG and HEIC photos, MP4 and MOV video, and audio (M4A support varies by `c2pa-rs` version; WAV is the safe choice).
3. **Recorded edits** (crop, trim, blur) as C2PA actions, with redaction recorded as redaction, not as tampering.

Two things the plan has to be honest about:
- **A phone's key needs a certificate.** C2PA signatures carry an X.509 certificate. Each phone's key gets one from a small WePeep certificate authority, issued only after App Attest or Play Integrity passes. Public checkers (such as contentcredentials.org) will call those signatures "unrecognised" unless WePeep's authority joins the C2PA trust list through the conformance program. WePeep's own app and site will show them correctly.
- **"Countersigning" is a new manifest.** C2PA has no countersignature as such. The server adds its own manifest, signed with WePeep's certificate, that takes the phone's signed file as its ingredient. That is the standard's way, and what public checkers understand.

## 4. The plan (stop: waiting for approval)

Each step names what already exists.

1. **Native shell.** Capacitor project in `mobile/`, loading the hosted site, with an offline shell bundled. Exists: the installed web app, its offline page and outbox.
2. **Native capture.** A camera plugin on AVFoundation (iOS) and CameraX (Android) for photos, video and sound reports, replacing the browser camera inside the apps. Exists: the web camera (`components/camera/capture.tsx`), kept for the website.
3. **Sign at the moment recording stops, offline.** Capture time from the device clock, SHA-256 of the file, the general area only (rounded to about 1 km, never exact GPS), device model, "WePeep" and the app version; signed with a Secure Enclave or Keystore key (StrongBox where available). Saved with its credentials in the outbox. Exists: the web camera already fingerprints at capture (`proofOf`) and keeps it with the draft.
4. **Prove it is the real app.** App Attest and Play Integrity (with key attestation) on first launch and before upload; the server checks them and issues the phone's certificate. On failure the post is still accepted, marked "Captured in app, device not confirmed", with no capture boost.
5. **Server checks and adds WePeep's manifest** on upload (`lib/media/provenance.ts`), with the C2PA certificate.
6. **Recorded edits.** Crop, trim, face blur and plate blur each add a signed action on the phone. Plate blur is new; face blur exists.
7. **Anonymous posts** sign as "WePeep reporter", with no name or account id in the public credentials.
8. **Gallery uploads.** Read and verify existing credentials: valid camera credentials → "Captured on camera · Content Credentials"; AI → "Made with AI" (exists); broken → flagged for review; none → "Uploaded · no capture proof". Exists: reading and showing credentials.
9. **Show it.** A small "CR" pin on media with credentials; tapping opens a Proof section in Context (captured with, when, area, edits, signed by, "Unaltered since captured" or "Changed after signing"). Never "true" or "verified real".
10. **Keep credentials when shared.** Saving to Photos keeps the signed file as it is. Other apps (Messages, WhatsApp) often re-encode and strip it; nobody can promise otherwise. WePeep's own links show the label and the CR pin in their preview.
11. **Background, resumable uploads** with URLSession background tasks (iOS) and WorkManager (Android); a file leaves the outbox only once the server confirms it. Exists: resumable part uploads on the web.
12. **Duplicates and checks.** Perceptual hashes exist (near copies). New: compare the signed capture time and area with the reporter's claimed time and place, and show mismatches in Context. The On scene badge only for in-app captures with an area and a passed attestation.

**Needs the owner's say before building:** the "capture boost" and the On scene rule change how the score is worked out. Under the rules in `CLAUDE.md` that change will be shown, as a diff of `lib/posts/score` and its numbers, before it is made.

## 5. Certificates and keys needed before launch

| Where | What | Status |
| --- | --- | --- |
| Server signing (website uploads, WePeep's manifest on app uploads) | A C2PA trust-list certificate and key (`C2PA_SIGN_CERT`, `C2PA_SIGN_KEY`) | Development certificate now |
| Phones' certificates | WePeep's own small certificate authority (to join the C2PA trust list later) | Not built |
| iOS attestation | App Attest entitlement on the App ID | Not set up |
| Android attestation | Play Integrity API on a Google Cloud project linked to Play Console | Not set up |
| Push | An APNs key (Apple) and Firebase Cloud Messaging (Google) for the native apps; the website keeps Web Push | Not set up |

## 6. What App Store and Google Play review will ask

- **Camera, microphone and location:** a plain reason for each (`NSCameraUsageDescription`, `NSMicrophoneUsageDescription`, `NSLocationWhenInUseUsageDescription`; Android runtime permissions). Location "while using" only, never background. Say that only a general area is kept.
- **Attestation:** no special review, but App Privacy (Apple) and Data safety (Google) must list device identifiers if any are kept. Keep none.
- **User-generated content (Apple 1.2):** report, block, filtering, and published contact details. All exist.
- **Account deletion inside the app:** exists.
- **Age rating:** news with user posts usually rates 13+ or higher; teen accounts need the lawyer's answers first.
- **Google Play:** the news-app declaration, and the Data safety form.
