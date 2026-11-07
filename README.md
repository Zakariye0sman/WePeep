# WePeop

A place to report what you saw and to argue about what is true. Three things hold it together:

1. **Citizen journalism.** Anyone can post a report, footage, a clip or a local issue, tagged to a town or neighbourhood, with the time it was posted and the time it happened.
2. **Discussion weighted by evidence.** A post is made of claims. Each claim carries its evidence and one of five badges. Reach comes from the evidence behind a post's claims and never from likes, replies, shares or views.
3. **A fact-check that shows its work.** Every claim has a Breakdown: the rating and why, how many sources are truly independent, what each piece of evidence does and does not show, and which AI model wrote it.

It is one app: a website that is installed on a phone. The website is for looking around; signing in and everything a person does is in the app. Home mixes posts with newsrooms' reports; the clips (short videos and pictures) are a screen of their own; stories, an Inbox, and a map of the news (Discover) complete it.

> Since 22 October 2026 prosophic.com shows only a coming-soon page, and the app runs on its owner's PC. See [`docs/running/live-site.md`](docs/running/live-site.md).

## Run it

Requirements: Node.js 20.9 or newer (built and tested on Node 24).

```bash
npm install
cp .env.example .env        # then set AUTH_SECRET: npx auth secret
npm run dev                 # http://localhost:3000
```

Signing in during development, made-up data, the commands and every setting are in [`docs/running/development.md`](docs/running/development.md).

## Where to read more

| Folder | What is in it |
| --- | --- |
| [`docs/features/`](docs/features/) | What each part does and why: posts, claims and the fact-check, clips and the camera, stories, the map, messages and notifications, newsroom reports, accounts and settings, moderation and safety, community and wellbeing, the app, the legal pages. |
| [`docs/running/`](docs/running/) | Running it: development, background work, the live site, the database, the admin portal, known limits. |
| [`docs/decisions/`](docs/decisions/) | The plans and the decisions behind them, as the owner made them. |
| [`docs/product/`](docs/product/) | Every feature with its status (internal), and a short public version. |
| [`docs/launch/`](docs/launch/) | What a public launch needs, and the iOS and Android apps. |
| [`docs/plans/`](docs/plans/) | Proposals waiting for the owner's approval: the design audit, simplifying the app, the map. |

Start at [`docs/README.md`](docs/README.md).

## Where the code is

```
src/app/            pages and server functions (one folder per address; actions.ts holds what a signed-in person can do)
src/components/     what is drawn, in folders by what it is for: shell (the app's frame), posts, claims, clips, stories,
                    messages, camera, composer, maps, people, settings, accounts, search, feed, media, news
src/lib/            what is known and decided, in the same way: posts, claims, factcheck, clips, stories, messages,
                    notifications, moderation, accounts, media, places, news, search, site, outbox, jobs, storage
src/worker.ts       the background worker
prisma/             the data model (schema.prisma) and made-up data for developers (seed.ts)
supabase/           the database's migrations, which Supabase applies
tests/  e2e/        unit and integration tests (Vitest); browser tests (Playwright)
scripts/  admin/    running and looking after the site; the private admin portal
public/  assets/    files served as they are; the owner's artwork
docs/               the documents above
```

Each file's first lines say what it is for, and name the document it belongs to.
