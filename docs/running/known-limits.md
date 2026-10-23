# Known limits

What Prosophic does not do yet, or does only in part, and why.

- A photo whose faces are blurred loses its camera's Content Credentials: the blurring happens in the browser, which re-makes the picture before it is sent. Safety comes before the proof. A video keeps its record, because it is blurred on the server after its credentials were read.
- The site's own signature is only as good as its certificate. With the development certificate it shows a file is unchanged since Prosophic published it, not that Prosophic is who signed it.
- Face-blur boxes are drawn by hand unless the browser can detect faces. In a video, a box stays where it is drawn for the whole video: nothing follows a face that moves, so the reporter must check the video through (the preview shows exactly what will be blurred). Blurring a video re-encodes it on the server, which takes time and processing; one video at a time, up to 3 minutes.
- The analysis reads text. It cannot view photos, video or PDFs; it says so in the Breakdown.
- Which outlets share an owner, and which reports repeat one original, is data in `SourceGroup`. There is no screen for maintaining it yet.
- A post's score is the average of its marked claims, so leaving a weak sentence unmarked avoids its penalty. The analysis does not yet look for unmarked claims.
- Uploads are processed in memory during the request. Large videos need a machine with memory to match.
- Not yet exercised against the real thing: the S3 storage driver, sending mail, the Anthropic provider (Groq has been run end to end), and Postgres. Google sign-in has been checked as far as Google's own account page (the keys and both return addresses are accepted); no test signs in with a Google account.
- The app (see `docs/decisions/app-plan.md`) has been checked in a desktop browser: the manifest, the icons, the service worker and the offline page. Installing it on a phone needs the site online over `https://`; that, and the Install button itself, have not been tried on a real phone. With no connection it can write and keep a report (the outbox), and shows nothing else: no feeds, no posts, no messages are kept on a device.
- The map's pictures come from OpenStreetMap's public tile server, through this site. That is fine for a small site; with real traffic, OpenStreetMap's rules ask for a tile provider of your own (several are paid, some free at low volume) or self-hosted tiles: change the address in `src/lib/places/tiles.ts`.
- Messages are not end-to-end encrypted. Photos, videos and voice messages can be sent in a message; documents cannot.
- Messages and notifications arrive at once over a connection this one server keeps ("As it happens"); with several servers, that needs a shared channel between them.
- The Terms, Privacy Policy and Cookie Policy have not been reviewed by a lawyer, and two facts in them are still to be set (`GOVERNING_STATE`, `DATA_LOCATION` in `src/lib/site/index.ts`).
- When the Terms change, people are not asked to agree again: the new date is shown on the page, and each account keeps the version it agreed to.
- The outlet lean table and the list of feeds are in code (`src/lib/news/lean.ts`, `feeds.ts`); changing them is an edit and a deploy.
- After changing `prisma/schema.prisma`, restart `npm run dev`: the background worker keeps running the code it started with.
