# Prosophic: plan for the rebuild

Status: **waiting for your review.** Nothing is built yet beyond this plan and the data model
([prisma/schema.prisma](prisma/schema.prisma)). The current site is untouched and still live.

## What is being built

One app with three parts that share the same posts, claims and evidence:

1. **Citizen journalism.** People report what is happening where they are: a report, footage, or a local issue, with
   a place and both times (when it happened, when it was posted).
2. **Debate where proof beats volume.** Posts are made of claims. Each claim carries evidence and a badge. How widely
   a post is shown depends on its evidence, never on likes or replies. No viewpoint is removed.
3. **An open fact-check.** Every claim has a Breakdown panel that shows why it has its rating: the sources and
   whether they are independent, each piece of evidence, where the claim first appeared, how it is framed, how
   confident the analysis is, and which AI model produced it.

They connect: footage from a report can be attached as evidence to a claim in a debate, and it gets the same badge
and Breakdown wherever it appears.

## Decisions already made

| Decision | What you chose |
| --- | --- |
| Approach | A new Next.js app that replaces the Python site once it works. Nothing is deleted until you say so. |
| AI for the fact-check | The provider is a setting. It runs on the Groq key you have now; adding `ANTHROPIC_API_KEY` switches it to Anthropic. |

## Stack (versions checked on 2 October 2026)

- Next.js 16 (App Router), TypeScript 7, Tailwind CSS 4
- Prisma 7.10.0 with SQLite in development; the same schema is valid for Postgres (I checked both)
- Auth.js (next-auth 5) with email magic links and Google sign-in; usernames can be pseudonyms
- Zod 4 for validation, Vitest 5 for unit tests, Playwright for two end-to-end smoke tests
- Uploads behind one storage interface: local disk now, S3-compatible storage later
- A database-backed job queue (the `Job` table) for fact-checks and media processing

Two version notes. Prisma's "latest" download is currently a release candidate (8.0.0-rc.19), so I am using the last
stable release instead. Auth.js version 5 is still labelled beta by its authors, although it is the version built for
this kind of app; the alternative is the older version 4.

Node.js 24 (the current long-term-support release) is now installed for your Windows account. That is the only
change made to this PC so far.

## Where the code will live

Not in this folder. This folder is inside OneDrive, and a Next.js project keeps tens of thousands of small files in
`node_modules`, which OneDrive tries to sync and locks while it does. I propose `C:\Users\Zakariye Osman\dev\prosophic`.
A folder outside OneDrive has no backup of its own, so it should also be pushed to a private GitHub repository.

## How ranking works (draft)

A post's visibility comes from its claims only.

- **Per claim:** `score = status weight x (0.4 + 0.6 x evidence strength)`.
  - Status weight: Corroborated 1.0, Supported 0.75, Disputed 0.4, Unsupported 0.1, Contradicted by evidence 0.
  - Evidence strength rises with each *independent* source and levels off, so ten links to one owner count as one.
    A primary document or official record counts for more than a news article, and an opinion piece for very little.
- **Per post:** the average of its claims' scores. A post with no marked claims gets a low fixed score.
- **Likes, replies and views are not in the formula at all.** "Helpful evidence" votes can nudge the weight of a piece
  of evidence within a small fixed range; they cannot lift an unsupported claim.
- **Wide feeds** (Breaking, Most Corroborated, Debate) only carry posts above a threshold. Below it a post is still
  on its author's profile, in its thread, and in the Following feed of people who follow them.
- **Breaking** also fades posts with age; **Most Corroborated** does not.

The exact numbers will be in the README and covered by tests, so they can be argued with and changed.

## How source independence works

Every piece of evidence points at a source (an outlet, a public body, a document, a reporter here). Sources are
grouped when they share an owner, or when they all repeat one original (a wire story, one press release). A claim's
"independent sources" is the number of groups, not the number of links. Three outlets owned by the same company
reporting the same thing count as one.

## How the fact-check works

1. Adding or changing a claim, evidence or counter-evidence queues a job.
2. The job gathers only what is attached to the claim (and what can be fetched from those links) and asks the model
   for a breakdown in a fixed JSON shape.
3. The answer is checked before it is stored: it must match the shape, and every source it cites must be one of the
   items it was given. A citation to anything else is rejected, and the run is retried or recorded as failed.
4. If there is not enough to judge, the rating is **Insufficient evidence**. The model is told this is the correct
   answer in that case, not a failure.
5. Results are cached by the exact claim and evidence they covered. New evidence makes a new version; old versions
   stay visible, marked as replaced.
6. Every breakdown shows that it is AI-generated, which model and provider ran it, and when. Anyone can flag one as
   wrong; flags and how each was resolved are public.

## Reporter safety

- Images are re-encoded on upload so EXIF, GPS and device data are gone before anything is shown.
- Location is the town or city by default. An exact position is stored only if the reporter switches it on for that
  post.
- Face blur for photos runs in the browser before upload, so the unblurred photo never leaves the phone.
- Usernames can be pseudonyms. Email is used only to sign in and is never shown.

## Build order

Each step ends with the tests passing and the flow working in a real browser, at phone width first.

1. **Sign-in:** magic link and Google; choose a username.
2. **Posts and uploads:** the four post types, media with metadata stripped, the composer.
3. **Claims and evidence:** mark a sentence as a claim, attach evidence, the five badges.
4. **Ranking:** the formula, the feeds and their tabs.
5. **Fact-check pipeline:** the job queue, the provider setting, validation, caching.
6. **Breakdown panel.**
7. **Debate threads:** replies that challenge one claim with counter-evidence; the debate hub by topic.
8. **Local view:** `/local/[place]`.

Then: fictional seed data covering every badge state, the README, `/how-it-works`, `/rules`, and a final run-through.

## Questions for you

These change what gets built, so I would rather ask than guess.

1. **What carries over from the current site?** The brief does not mention the News page (outlet headlines with AI
   reliability scores), networks, messages, or Ask AI. As written, the new app has none of them. Tell me which, if
   any, you want kept.
2. **Accounts and posts.** The live site has about 15 accounts and 43 posts. I can import accounts by email (people
   would sign in with a magic link; passwords do not carry over because the new sign-in has none) and import posts
   as debate posts. Or start empty.
3. **Look and feel.** Keep the cream and emerald look and the layout you settled this week (logo and Upload in the
   bar, three columns, the corner buttons), or design fresh for the "newsroom" feel the brief describes?
4. **The map on local pages.** A real map needs map images from an outside service (OpenStreetMap), which means
   visitors' browsers contact that service. The alternative is a list by place with no outside service.
5. **Blurring faces in video.** Photos are straightforward. Video needs every frame processed, which is slow on this
   PC. I propose photos first and short video clips after, clearly labelled until then.
6. **Auth.js version:** 5 (current, labelled beta) or 4 (older, labelled stable). I recommend 5.
7. **Where the code lives:** the folder and private GitHub repository proposed above.
8. **Committing the current site.** The Python project has one commit and 223 changed files that are not committed.
   Before it is replaced, it should be committed as it stands. I have not committed anything; say so and I will.

## What I can and cannot confirm today

- The data model is validated: it builds a SQLite database with 19 tables and is valid for Postgres.
- Fact-checks will run on Groq's free tier, which allows only a few requests a minute. It is enough to build and
  demonstrate with; it is not enough for real traffic.
- Google sign-in needs a Google client ID and secret, which are not set on this PC. Magic links can use the email
  settings the current site already has.
- This is a large build, comparable to the current site. It will take several working sessions, in the order above.
