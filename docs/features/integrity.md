# Discovery and integrity

What the owner's spec of 29 October 2026 asked for under discovery, moderation and technical work, as built in batch 8.

## Finding things

- **Search** finds events too, by their titles, beside people, places and posts (`src/lib/search/index.ts`).
- **Watch history** (You, Saved, "Watched on this phone" (`/saved#watched`), `components/posts/watched.tsx`): what this phone opened and watched, with what each was called, for 60 days. It is kept on the phone and never sent, as the Privacy Policy promises, and can be cleared.
- **Not interested** (a card's or a clip's "…"; `NotInterested`, `src/lib/posts/not-interested.ts`): the post is left out of that reader's feeds and clips. Only they know, and it moves nothing for anyone else. Settings, "Content and feed", clears them.
- **The daily briefing** (`/briefing`, Home, You; `src/lib/posts/briefing.ts`): the last day from the reader's place and the people, places and communities they follow, verified reports first, at most eight, and what is still developing. It ends. With nothing of their own to go on, the day's verified reports. Asked for in Settings, Notifications, a notification says it is ready at the hour they chose, in their own time (`sendBriefings`, hourly).
- **Translating comments**: in the clips' comment sheet as under a post.

## Using less data

Settings, Appearance, "Use less data" (or the phone's own data saver): smaller pictures in the feeds, and no video plays by itself (`components/feed/low-data.ts`). Not built: adaptive video streaming (it needs every video encoded several times, which this server is too small for).

**Uploads that resume** (`PartialUpload`, `src/lib/media/parts.ts`, `/api/media/parts`, `src/components/composer/upload.ts`): a file of 8 MB or more goes up in parts of 4 MB, each fingerprinted, and the phone asks which have arrived before it goes on, so a signal lost at 90% costs one part and not the whole video. It also keeps each request under the 100 MB a Cloudflare tunnel lets through. The parts are the file as sent, metadata included, which nothing else here keeps, so they last until the file is whole, 6 hours at most otherwise, and the panic button and deleting the account take them at once. A file with takes to join goes whole, as before.

## Integrity

- **Breaking and new accounts** (the spec: "Account age or reporter level required before posting to Breaking"): a report from an account made in the last 24 hours is not carried in Breaking (`BREAKING_ACCOUNT_HOURS`). It is up on its page, its place and its profile, and its author sees it in Breaking themselves.
- **Community notes** (`CommunityNote`, `src/lib/posts/community-notes.ts`): anyone whose account is at least 7 days old may propose a note on someone else's post: what readers should know, and a source. It is shown in the post's Context once three other people found it helpful, and at least twice as many did as did not. Written again, its ratings start over. A post's author neither writes nor rates one on it. A note never changes a label or where a post appears. Moderators can take one away.
- **Coordinated posting** (`src/lib/moderation/campaigns.ts`, `/moderation#campaigns`): the same words (40 characters or more) or a link to the same page from three or more accounts within 48 hours, with how many are new this week. This is only where moderators should look: people often share the same news, so nothing happens by itself.
- **The transparency report** (`/transparency`, `src/lib/site/transparency.ts`): what was decided, counted from the records as they stand, for the last 30 days and for all time, as numbers: posts taken down under each rule, context added, reports and appeals upheld or not, complaints and rights of reply. Requests from authorities (police, courts, other government bodies; for information about someone, or to take something down; and how each ended) are written down in the admin portal's Requests page (`src/lib/site/authority-requests.ts`, `AuthorityRequest`) and only counted: the record has no place for who or what a request concerned. The counts appear on the report only when `PUBLISH_AUTHORITY_REQUESTS="yes"`, because what may be said in public about such orders is for a lawyer to clear first, and a count once published must keep being published.
- **Media literacy tips** (`src/lib/site/literacy.ts`): one a day on Home's first page, the same for everyone, put away with a tap until the next.
