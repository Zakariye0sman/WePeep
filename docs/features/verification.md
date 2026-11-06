# Labels and verification

Every post's label (Verified, Unverified, Disputed or False), who verifies, appeals, "I saw this too", how well supported a post is, corrections, and where footage came from. The owner asked for all of it in the spec of 29 October 2026 ("Trust and verification (ship first)"); the whole spec, and what is in which batch, is in [the spec's plan](../decisions/news-app-spec.md).

## The label

Rules in `src/lib/posts/labels.ts` (pure functions) and `src/lib/posts/status.ts` (which keeps the label up to date). The label is stored on the post (`Post.status`, with `statusAt`), so that a feed can choose by it in one query. It is worked out again whenever a claim's badge changes, a verifier decides, or a moderator's context is added.

In order, the first that applies:

| Label | When |
| --- | --- |
| A verifier's decision | A decision that stands (the latest not withdrawn) is the label: Verified, Disputed or False. |
| False | Every claim in it is Contradicted by evidence. |
| Disputed | A claim is Disputed or Contradicted, or a moderator added context after a "misleading" report was upheld. |
| Verified | Every claim is Supported or Corroborated, and at least one is Corroborated (two or more independent sources). |
| Unverified | Anything else, including a post with no claim marked. |

**Popularity never changes a label.** Likes, views, reposts, shares and "I saw this too" are not read by these rules. A post with a million likes and nothing behind it says Unverified.

**Firsthand, analysis or opinion** (`Post.stance`). The reporter says which when they write it; the camera's clips are Firsthand. A post from before this was asked says none, so none is guessed. An opinion says "Opinion" where a report would say Unverified or Verified, and can still be Disputed or False. Nobody can say "I saw this too" on an opinion, and it is not in the verifiers' queue.

**Colours.** Green Verified, amber Unverified, grey Disputed, red False; red is also kept for Breaking. Each label has its own shape too (a tick, a clock, arrows pulling apart, a cross), so none is told apart by colour alone. The claims' badges use the same colours: Unsupported is amber like Unverified, Disputed grey, Contradicted red. `tests/app.test.ts` checks every pair is readable (4.5:1) in both themes.

## Verifiers

Code in `src/lib/posts/verification.ts`. A verifier is a trained reviewer, a trusted member of the community or a partner newsroom (`User.verifierAs`), given the role from the server: `npm run account:verifier -- <username or email> REVIEWER | COMMUNITY | NEWSROOM | NONE`. Moderators and administrators are reviewers without it.

- **The queue** (`/verify`, linked from the You screen for verifiers): appeals waiting, then reports from the last two weeks that are Unverified or Disputed with no decision, those the most people say they saw first. That order puts a report in front of a verifier; it never decides its label.
- **A decision** is made on the post, under Context: Verified, Disputed or False, a note of what was checked and what it showed (10 to 600 characters), and up to five links to sources. It shows the verifier's name and kind. It replaces any decision before it (kept, marked withdrawn), and the reporter is told. Nobody decides on their own post.
- **Withdrawing** a decision leaves the label to the claims' evidence again.
- **Appeals.** The reporter of a Disputed or False post can appeal, saying why (one appeal open at a time). A verifier who did not make the decision appealed decides it: upheld (the label then follows what the evidence says, or the label the verifier gives), or not upheld, with a note the reporter reads. The reporter is told either way.

## How well supported it is

`src/lib/posts/confidence.ts`: a bar in a post's Context, under the label it explains, never in place of it, with what it counts written under it. Since 6 November 2026 (the owner: the label and the bar side by side could seem to disagree) the label alone is at the top of the post, as its one verdict; a tap on it opens the Context.

- independent sources: the most behind any one claim (22 points each);
- witnesses: people who said "I saw this too" (4 each; 12 for one on scene);
- other angles: other people's pictures or videos of it, in replies or quoting it (10 each).

Capped at 100. Verified lifts it to at least 80, Disputed holds it at 45 or less, False sets it to nothing. In words: Strongly supported (80+), Well supported (50+), Some support (20+), Little support yet.

## "I saw this too"

`src/lib/posts/corroboration.ts`, from the post's Context (`components/posts/corroborate-button.tsx`). Signed-in people, on someone else's report (not a reply or an opinion); said again, it is taken back; the reporter is told once. Before it is said the person can let their phone work out how near the report's place they are (its exact spot when the reporter shared it). Only the distance is sent, never their position (`components/camera/near.ts`); within 300 m they were "on scene". At most 30 an hour.

## Where footage came from

- **On scene** (`src/lib/posts/capture.ts`). A picture or video recorded with Prosophic's camera is marked so (`MediaAsset.capturedInApp`). When the reporter lets it, their phone works out how far it is from the place they typed, from that place's point on the map (`/api/places/point`), and only the distance is sent (`MediaAsset.capturedDistance`). Every file within 300 m: "On scene". Farther: "Recorded 2 km away" (rounded). No distance: "Recorded in app". The distance is asked only within half an hour of recording, and never for a draft opened again.
- **Uploaded, not recorded in app**: any file chosen from a phone or a computer (every file the camera did not vouch for). Files from before this was kept say nothing.
- **First posted by** (`src/lib/media/originals.ts`). A file that is the same as one someone else posted earlier (the same fingerprint, sha256) is marked a copy of the earliest, and the post credits that reporter. Near copies (cut or re-encoded) need a fingerprint of the pictures themselves: not built.
- **Near copies** (`MediaFrame`, `NearCopy`, `src/lib/media/near-copies.ts`, `/moderation#copies`). Footage cut or re-encoded is no longer the same file, so what it looks like is fingerprinted after posting: 64 bits for a picture, and for each second of a video's first two minutes, from the published copy. A file is compared with other people's only, so one person's anonymous and public posts are never tied together. A likeness is only a likeness: two reporters filming the same fire can look alike, and "First posted by" on someone's own footage would call them a thief. So moderators see the two posts, and only they can confirm it; until then nothing shows on either post. Once confirmed, the later post credits the first and both reporters are told, without being told who the other is, so an anonymous reporter stays anonymous. "Not the same" is not asked again, a confirmed credit can be undone, and nobody decides about their own footage. Flips and heavy crops are not caught. An hourly sweep fingerprints what was still being edited when posted, and older files.
- **Saving a copy** (a post's menu, a clip's, and the post's page; `/post/<id>/copy`, `src/lib/media/credit-copy.tsx`). The spec: "Credit watermark on downloads and shares, linking back to the original verified post". A post's first picture or video is saved with a strip burnt in along its foot: who reported it, its label when saved, and the post's address. Footage credited to someone who posted it first names them and links to their post, and it is their decision, not the re-uploader's. "What you post stays yours" (the Terms), so handing it to others is for the reporter to allow: they can always save their own, and others can if they chose "Let people save a copy of my footage" in Settings, Privacy (off unless chosen). An anonymous post is saved by its reporter alone, and still says "Anonymous source". A post labelled False is saved by nobody: a copy would go where its label does not. Blocks count. Copies are made when asked for and kept nowhere; a video is at most two minutes, one at a time, as re-encoding is the heaviest thing this server does. A label can change after a copy is saved, which is why it carries the link. A strip can be cropped off: it is a credit, not a lock.
- **How it spread** (on the post's page, `?spread=1`, since 5 November 2026; `src/components/posts/how-it-spread.tsx`): where its footage first appeared, then each repost and quote in order, and how many private messages it was sent in (never which).

## Corrections

- **Marked corrections.** Editing a post, its reporter can tick "This corrects a mistake" and say what, in a line (5 to 200 characters). The post then says "Corrected" with the note, in plain view, and the edit history marks it.
- **Telling the people who saw it** (`src/lib/posts/corrections.ts`). When a reporter corrects a post, or its label gets worse (now Disputed or False), everyone who opened it in the last 60 days, liked, reposted, saved, said they saw it or sent it in a message is told (at most 2,000 people). A view is noted for this alone (`PostView`: who and when, kept 60 days, then deleted by the daily housekeeping). The reporter is never told about their own post this way.

## Sharing

- **Before sharing or reposting** a post that is Unverified, Disputed or False, the app asks: "This hasn't been confirmed yet. Share anyway?" (or "has been disputed", "has been rated false"), with a way to see what is known. It never stops anyone.
- **The verified card** (`/post/<id>/card`): a picture of a verified post with its label, who verified it and what they checked, and its sources' sites. Only a Verified post (not an opinion) has one. It is the picture other apps show with a link to it, and its Context offers it to share.

## Context

Above the discussion on every post's page: its label and what it means, what verifiers found (with their sources, and withdrawn decisions marked), its claims' badges, its witnesses and the "I saw this too" button, where it came from, the appeal for its reporter, and a verifier's tools.
