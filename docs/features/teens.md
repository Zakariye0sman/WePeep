# Accounts for teens

The owner decided on 1 November 2026: teens with stricter settings and a parent's supervision, not 17 and over only.
`lib/accounts/teens.ts`.

| Age | What happens |
| --- | --- |
| Under 13 | Turned away as they join. The account just begun is deleted, nothing typed is kept, and a cookie stops the form being tried again for a day. |
| 13 to 16 | A teen's account: closed until an adult agrees, then the stricter settings below. |
| 17 and over | An ordinary account. A teen's account becomes one when they turn 17, and they are told. |

Only the month and year of birth are kept. In their birth month someone counts as the younger age. The question names
no age and says nothing of what the answer changes, so that nobody is led to give another.

## How a parent agrees

The teen is shown a code. An adult opens You, then Family, and types it. Until then `getViewer` returns null for the
account, so everything treats it as signed out, and `requireViewer` sends it to `/welcome/parent`.

The adult must have an account and be 18 or over by the age they gave. **This shows that an adult agreed, not that they
are the parent.** A code lasts 7 days. An account no adult agrees for in 30 days is deleted. If a parent stops
supervising or deletes their account, the teen's account closes again, but is not deleted.

## What is different on a teen's account

Built to Minnesota's HF 4138, signed 26 May 2026, in force July 2027, for accounts under 16 (the owner's first market),
and applied to everyone under 17 because the owner's choice was 13 to 16.

| The law, as reported | Here |
| --- | --- |
| Parental consent | Closed until an adult agrees |
| Highest default privacy | `TEEN_PINNED`: not findable by search, place off the profile, follows hidden, replies, mentions and messages from people they follow only, read receipts and activity off, nobody responds with footage, no copies, upsetting footage covered with no Show button, place held back 3 hours. Kept on by `keptOn` whatever is sent, and the controls are disabled |
| No infinite scroll | In the clips, "Show more" instead of more arriving. Home is already pages |
| No autoplay | `autoplayOn` is false, and its switch is hidden |
| No push notifications | `deliver` sends nothing. An emergency contact's alert (`urgent`) still goes: this is a safety call for a lawyer to confirm |
| No metrics that reward clicks or time | No Insights (the reporter's record and each post's numbers, one page) |
| No personalised feeds | Home is by evidence and time. The clips' sections are genres they chose themselves: for a lawyer to confirm |
| No targeted ads, no sale of data | Prosophic has neither |
| Parents see time spent, set daily and weekly limits, and set hours | `/you/family/<username>`, counted by `components/safety/teen-time.tsx` a minute at a time |

Beyond the law: no exact position is ever kept on a post or sent in a message.

## What a parent can see

Who the teen is on Prosophic, their minutes for the last 7 days, and the limits. Never their messages, whom they follow
or anything else. The teen sees the same at You, Family.

**Whatever the limits, the You screen stays open**, because the panic button is on it. A time limit must never stand
between someone and help.

The limits are enforced in the browser (`TeenTime`), with the time counted on the server. Someone who disables scripts
gets past the screen. They are a parent's control, not a lock.

## For a lawyer

- Whether Prosophic is covered at all: HF 4138 is reported to apply from 10,000 accounts. Exact definitions and
  exemptions were not read from the statute.
- Whether a code from an adult's account is consent enough.
- Asking for a month and year: HF 4138 is reported to say age should come from what is collected in the ordinary course
  of operation, with no more collected for the purpose.
- The emergency alert's exception to no push, and whether chosen genres count as a personalised feed.
- **Minnesota Statutes 325M.335 (a warning label):** in force since 1 July 2026, under challenge in *NetChoice v.
  Ellison* (D. Minn.), with a preliminary injunction hearing listed for 18 November 2026. It would require a mental
  health warning, with the 988 lifeline, each time someone opens a covered platform, for every user. **It is not built.**
  Nothing here says whether Prosophic is covered: the statute's definition was not found.
- COPPA, as amended (compliance from 22 April 2026), for under 13s.
- Other states' laws on teen accounts, as the app leaves Minnesota.
