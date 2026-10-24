# Running it on this computer

Starting the site for development, the commands, and the settings it reads.

## Run it

Requirements: Node.js 20.9 or newer (built and tested on Node 24).

```bash
npm install
cp .env.example .env        # then set AUTH_SECRET: npx auth secret
npm run db:local            # a Postgres on this computer, with the databases made (keep it running)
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
| `npm run db:local` | The Postgres on this computer for development (docs/running/database.md); keeps running until Ctrl+C. |
| `npm run db:migrate [-- <address>]` | Brings a database up to date with `supabase/migrations` (the development one by default). |
| `npm run db:new-migration -- <name>` | After a change to `prisma/schema.prisma`: writes the migration for it. |
| `npm run db:restore -- <copy> [<address>]` | Puts a copy from `backups/` back into an empty, migrated database. |
| `npm run db:seed`, `npm run db:unseed` | For developers and tests only: add made-up data, and take it out again. Never on a site people visit. |
| `npm run worker` | The background worker as its own process (see "Background work"). |
| `npm run account:delete -- <username or email>` | For whoever runs the site: delete an account that was asked for by email. Shows what would go; add `--yes` to do it. |

## Settings

All in `.env` (see `.env.example`). Never commit `.env`.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | The Postgres address. Empty: the development database on this computer (`npm run db:local`). The live site's is Supabase's (docs/running/database.md). |
| `DATABASE_SSL_CA` | Supabase's certificate file, to have its server checked as well as the connection encrypted. Optional. |
| `DATABASE_POOL_MAX` | How many connections at most. 5 by default. |
| `AUTH_SECRET` | Long random secret that signs sessions. `npx auth secret` makes one. |
| `AUTH_URL` | The address people reach the site at. |
| `EMAIL_SERVER_HOST`, `EMAIL_SERVER_PORT`, `EMAIL_SERVER_USER`, `EMAIL_SERVER_PASSWORD`, `EMAIL_FROM` | The SMTP server that sends sign-in links. Required in production: without it, sign-in fails there rather than showing links on the page. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google sign-in is offered only when both are set. |
| `AUTH_APPLE_ID`, `AUTH_APPLE_TEAM_ID`, `AUTH_APPLE_KEY_ID`, `AUTH_APPLE_KEY` | Sign in with Apple is offered only when all four are set: the Services ID, the developer team's ID, the key's ID, and the key (the `.p8` file's path, or its text). See "Sign in with Apple". |
| `FACTCHECK_PROVIDER` | `groq` (the one Prosophic uses), `anthropic` or `none`. Empty: Groq if `GROQ_API_KEY` is set, otherwise Anthropic if `ANTHROPIC_API_KEY` is set, otherwise none. |
| `FACTCHECK_MODEL` | The model's name at that service. Empty: `claude-opus-5-5` for Anthropic, `openai/gpt-oss-120b` for Groq. |
| `ANTHROPIC_API_KEY`, `GROQ_API_KEY` | The key for the chosen service. |
| `GNEWS_API_KEY` | A gnews.io key for the newsroom reports in Home's feed. Without one, they come from the outlets' own feeds alone. |
| `NEWS_FEEDS` | `off` stops the site reading the outlets' feeds. |
| `STORAGE_DRIVER` | `local` (a folder) or `s3` (any S3-compatible storage). |
| `STORAGE_LOCAL_DIR` | The folder, for `local`. Default `./storage`. |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | For `s3`. |
| `C2PA_SIGN_CERT`, `C2PA_SIGN_KEY` | The certificate (with its authority's after it) and its private key that published files are signed with: a file's path, or the PEM text. Empty: files are published unsigned. `npm run c2pa:cert` makes a pair for development. |
| `C2PA_TSA_URL` | Optional. A time-stamping service, called once for each file signed, so a signature still checks after the certificate expires. |
| `C2PA_TRUST_ANCHORS` | Optional. The authorities whose signers the site recognises (PEM: a path or the text). |
| `WORKER_IN_APP` | `1` (default): the web server runs the background queue itself. `0`: a separate `npm run worker` does. |
| `ANDROID_APP_PACKAGE`, `ANDROID_APP_SHA256` | Only when there is an Android app (see `docs/decisions/app-plan.md`): its package name and its signing key's SHA-256 fingerprint. Empty: the site vouches for no app. |

With no fact-check service configured the site still works: claims keep the badge their evidence earns, and the Breakdown says no analysis has been written.
