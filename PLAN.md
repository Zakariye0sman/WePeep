# Prosophic rebuild: plan and progress

The brief, the decisions and the reasoning are in the reviewed plan (kept in the old project at
`prosophic-next/PLAN.md`). This file tracks where the build is.

## Decisions in force

- A new Next.js app that replaces the Python site once it works. Nothing in the old site is deleted until the owner says.
- Scope is the brief: citizen reports, evidence-weighted debate, the transparent fact-check. The old site's News page,
  networks, messages and Ask AI are not being ported.
- Start empty (no import of old accounts or posts yet).
- Keep the logo and the paper-and-emerald identity, with a dark mode.
- Local pages are a list by place first; no outside map service.
- Face blur: photos first, in the browser before upload.
- Sign-in: Auth.js 5, emailed link, Google when configured. No passwords.
- The fact-check's provider is a setting: Groq now, Anthropic when `ANTHROPIC_API_KEY` is added.

## Build order and status

| Step | Status |
| --- | --- |
| Project, data model, database | Done. Prisma 7.10.0, SQLite, first migration applied. |
| Core logic: source independence, claim badges, ranking | Done, with 38 unit tests passing. |
| 1. Sign-in, username | Written and type-checked. Pages load in the dev server. Its browser tests are written but have not run yet (see "This machine"). |
| 2. Posts and uploads | Not started. |
| 3. Claims and evidence (composer, badges on the page) | Logic done; pages not started. |
| 4. Ranking in the feeds | Formula done; feeds not started. |
| 5. Fact-check pipeline | Not started. |
| 6. Breakdown panel | Not started. |
| 7. Debate threads | Not started. |
| 8. Local view | Not started. |
| Seed data, README, /how-it-works, /rules | Not started. |

## This machine

The PC has 3.7 GB of RAM. TypeScript, the Next.js dev server and a test browser each need several hundred megabytes,
and together they do not fit while the editor and a browser are open: Node stops with "heap out of memory" even though
its own heap is small, because Windows has no memory left to give it. In practice:

- run one heavy thing at a time (type-check, or unit tests, or the dev server);
- the end-to-end tests (`npm run e2e`) need the dev server, a browser and the test runner at once, roughly 1.5 GB free;
  close other programs first, or run them after a restart.

## Commands

- `npm run dev` the app at http://localhost:3000 (sign-in links are shown on the page and in `.dev-mail/` when no mail
  server is configured)
- `npm run typecheck`, `npm test` (unit tests), `npm run e2e` (browser tests)
- `npm run db:migrate` after changing `prisma/schema.prisma`
