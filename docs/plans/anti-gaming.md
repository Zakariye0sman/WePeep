# Anti-gaming (proposal: the score part waits for the owner)

12 November 2026, from the owner: "Anti-gaming protection. New accounts count less toward confirmations, phone
verification, rate limits, and detection of groups confirming together. Without this, the score can be faked on day
one." CLAUDE.md: the reliability and evidence score is never changed without asking; the change is shown first. So the
parts that change no score are built, and the parts that do are set out here, with what they would do, for a yes or no.

## The gap today

How well supported a report looks (the meter under its label, `src/lib/posts/confidence.ts`) is

    sources × 22 + on-scene witnesses × 12 + other witnesses × 4 + other angles × 10   (at most 100)

and every "I saw this too" counts in full, however old the account that said it. Five accounts made this morning that
say they were on scene take a report with nothing else behind it to 60, "Well supported". The label itself (Verified,
Disputed, False) is not open to this: it comes from verifiers and from evidence on its claims, never from witnesses.

## Built (no score changed)

- **Rate limits:** saying "I saw this too" was limited to 30 an hour for everyone; an account in its first day now has a
  third of that, as for posting and messages (`lib/posts/corroboration.ts`, `lib/moderation/limits.ts`). Five label
  challenges a day each (`challenge`).
- **Groups confirming together:** accounts that each said "I saw this too" on 3 or more of the same reports, within 10
  minutes of each other, in the last 30 days, are listed for moderators ("Accounts confirming together",
  `/moderation`; `lib/moderation/coordination.ts`, `tests/coordination.test.ts`). Nothing happens to them by itself.

## Proposed (changes the score: needs the owner's yes)

1. **New accounts count less.** Each "I saw this too" counts by the age of the account that said it: nothing in its
   first day, a quarter until it is a week old, half until a month, in full after that. (An account that verified its
   phone, 3 below, counts in full from its second day.)
2. **A group counts once.** On any one report, the accounts of a group found confirming together count as one
   witness: the strongest of them.
3. **Phone verification.** An account can confirm its phone number with a code by text message. The number is kept
   only as a fingerprint (to stop one phone verifying many accounts), never shown, and in the data download. It needs a
   text-message service account (for example Twilio Verify, about $0.05 a code at the time of writing: check before
   relying on it) and its keys, and a part in the Privacy Policy. Nothing else depends on it until it exists.

What the meter would say, worked with today's formula (`node`, 12 November 2026):

| Report | Now | With 1 and 2 |
| --- | --- | --- |
| 5 say they were on scene, all accounts made today; nothing else | 60, Well supported | 0, Little support yet |
| 1 independent source, 3 on scene from accounts over a month old | 58, Well supported | 58, Well supported |
| 4 on scene from 10-day-old accounts, 2 not on scene from 3-day-old ones | 56, Well supported | 26, Some support |
| 6 on scene, accounts over a month old that confirm reports together | 72, Well supported | 12, Little support yet |
| 1 source, 2 other angles, 2 on scene from accounts over a month old | 66, Well supported | 66, Well supported |

Reports supported by sources, other people's footage and established witnesses are unchanged; reports propped up by
new accounts or a group lose what those added. Labels are unchanged either way.

**Decisions for the owner:** yes or no to 1 and 2 (and the age steps: a day, a week, a month); whether to set up a text
message service for 3, and whether a verified phone should be needed to say "I saw this too" at all.
