# Prosophic rebuild: plan and progress

The brief, the decisions and the reasoning are in the reviewed plan (kept in the old project at
`prosophic-next/PLAN.md`). This file tracks where the build is.

## Decisions in force

- A new Next.js app that replaces the Python site once it works. Nothing in the old site is deleted until the owner says.
- Scope is the brief: citizen reports, evidence-weighted debate, the transparent fact-check, plus the old site's News
  page and private messages (the owner asked for both on 2 October 2026). Networks and Ask AI are not being ported.
- Start empty (no import of old accounts or posts yet). The site shows real information and real pictures only: no
  sample posts and no placeholder images anywhere a visitor can see.
- Keep the logo, the fonts and the cream-and-emerald identity. Cream for everyone by default; dark is a choice made with the button in the bar.
- Local pages are a list by place first; no outside map service.
- Face blur: photos first, in the browser before upload (boxes drawn by hand; found automatically where the browser can).
- Sign-in: Auth.js 5, emailed link, Google when configured. No passwords.
- The fact-check's provider is a setting. The owner chose Groq (3 October 2026); Anthropic stays supported and runs only if asked for by name (`FACTCHECK_PROVIDER=anthropic`).

## Build order and status

| Step | Status |
| --- | --- |
| Project, data model, database | Done. Prisma 7.10.0, SQLite, first migration applied. |
| Core logic: source independence, claim badges, ranking | Done and unit-tested. |
| 1. Sign-in, username | Done. Emailed link, Google when configured. Browser-tested. |
| 2. Posts and uploads | Done. Composer, uploads with metadata stripping, face blur in the browser. |
| 3. Claims and evidence | Done. Sentences marked as claims, evidence for and against, badges on the sentence. Browser-tested. |
| 4. Ranking in the feeds | Done. Breaking, Local, Most corroborated, Debate, Following. |
| 5. Fact-check pipeline | Done. Run end to end with Groq; Anthropic is supported but has not been run (no key yet). |
| 6. Breakdown panel | Done, with public flags and version history. |
| 7. Debate threads | Done. Replies, and challenges to one claim with counter-evidence. |
| 8. Local view | Done, as lists by place. |
| Seed data, README, /how-it-works, /rules | Done. Also /flags (public record) and /moderation. |
| Terms of Service, Privacy Policy, Cookie Policy | Done, with a one-time notice about cookies, links at the bottom of every page, agreement recorded at sign-up, account deletion and an hourly tidy-up. Two facts are still to be set before launch (governing state, where the servers are), and a lawyer should read them. |
| Private messages, and sharing | Done. Two-person conversations, sharing a news article or a post, a choice of who may write to you, blocking, deleting your own messages. |
| Sign-in page | Done. Two columns like the well-known sites, form on the right, real content on the left, policies at the bottom. |
| Real information only | The made-up demo data is out of the development database and is now a developer and test tool only (`db:seed` / `db:unseed`). |
| News page (carried over from the Python site) | Done. Three columns by outlet lean, AI reliability with reasons, search, filters, two windows, headlines on Home, "discuss this story". Run against the live feeds, GNews and Groq. |

Tests: 146 unit and integration tests, 4 browser tests, all passing on 2 October 2026.

## Not done yet

- It is not deployed. The Python site is still the one at prosophic.com, and nothing in it has been removed.
- See "Known limits" in the README: video face blur, a screen for source groups, a map, and the parts not yet run
  against a real service (S3 storage, Google sign-in, mail, Anthropic, Postgres).

## This machine

The PC has 3.7 GB of RAM. TypeScript, the Next.js dev server and a test browser each need several hundred megabytes.
They have fitted together here (the browser tests ran on 2 October 2026), but only just: when memory is short, Node
stops with "heap out of memory" even though its own heap is small, because Windows has no memory left to give. If that
happens, close other programs and run one heavy thing at a time.

## Commands

- `npm run dev` the app at http://localhost:3000 (sign-in links are shown on the page and in `.dev-mail/` when no mail
  server is configured)
- `npm run typecheck`, `npm test` (unit tests), `npm run e2e` (browser tests)
- `npm run db:migrate` after changing `prisma/schema.prisma`
- `npm run db:seed` adds fictional demo data; `npm run worker` runs the background queue as its own process
