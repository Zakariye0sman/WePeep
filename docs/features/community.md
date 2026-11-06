# Community and wellbeing

What the owner's spec of 29 October 2026 asked for under community, wellbeing and local usefulness, as built in batch 8.

## Local

- **"What's happening?"** (on the Ask nearby page, called Requests until 6 November 2026, `/requests#ask`, with the coverage requests since 5 November 2026; Discover's list): a question to the people near a place, about sirens, a helicopter or a crowd. It is a post with `asking` set: it has no label, is not carried in Breaking, is not sent to verifiers, does not count on the asker's record or in a place's reporters. Those who asked to hear from that place are told (`ASKED_NEARBY`, which they can switch off), and they answer underneath.
- **Watching a place** (a place's page; `Follow.alerts`, `src/lib/social/watch.ts`): each report from it tells them, as a report from their own place does. Questions and reports share one limit of three a day. Only places they chose are used, never where they are: this is as far as the spec's "travel mode" goes.
- **Reporters near you** (Discover's list, which was Home's Nearby tab until 6 November 2026, when the owner made the map and the list one screen): the three most trusted from the local directory (`src/lib/social/directory.ts`), and only those with verified reports. Never who posts most.
- **Good news**: reports tagged #goodnews, on the tag's own page (`/tag/goodnews`), the newest first. A reporter says so with the tag. (A page of its own, `/good-news`, showed the same; on 5 November 2026 the owner kept the tag alone, and the old address goes to it.)

## Recognition

- **Reactions** (the owner, 5 November 2026: "Keep 'I saw this too' ..., a like, and one emoji set"): a post has a like and "I saw this too"; on a tragedy, no like. Messages are reacted to, and comments get quick emoji, from one set (`src/lib/site/emoji.ts`). Thanking the reporter and marking a comment helpful were taken out that day; comments are in the order they were written.
- **A first report**: the reporter is welcomed and pointed to How to report (`FIRST_REPORT`).
- **The weekly recap** (`src/lib/accounts/recap.ts`, hourly work): what the last week's reports came to, for those who reported in it. It can be switched off. It is never a rank.
- **How to report** (`/help#how-to-report`): five short lessons.

## Kinder discussion

- **A moment first** (`src/lib/posts/rethink.ts`): a reply that looks hurtful, or a bare "wrong", is questioned once on the phone. Publishing again posts it. Nothing is sent or stored, and it removes nothing.
- **Slow mode** (`src/lib/posts/slow-mode.ts`): a post's reporter or a moderator lets each person comment once in one, five or fifteen minutes. The reporter is not slowed, and neither is a challenge with evidence.
- **Read before sharing**: the share button says so when a post has not been opened.
- **Disputed posts** show no reply count, and neither do slowed ones.

## Hard events

- **Memorial mode** (`Incident.memorial`, a curator's choice; `setMemorial`): quieter event pages for deaths. Requests for coverage close and "Anyone nearby?" goes.
- **Words that fit**: on a serious event, or a memorial, the heart gives way and comments ask for care.
- **If you need help** (`SUPPORT` notes): on an event's page. Only verifiers and moderators add them, because a crisis line must be right.
- **What happened next** (`OUTCOME` notes): how an event ended, on its page.

## The check-in timer

You, under the panic button (`src/lib/safety/check-in.ts`): a reporter sets a timer before going somewhere, with a note if they wish. If they have not checked in by then, their emergency contacts on Prosophic are told, with the note, through quiet hours too. It runs on the server, so it holds whatever happens to their phone. It needs a contact to tell. Text messages to a phone number would need a paid service, which is the owner's to decide.
