# Moderation and safety

How things are reported and decided, the brakes on floods and automation, and feedback to those who run Prosophic.

## Moderation

Four reasons a post can be removed, and no others: illegal content, doxxing, a credible threat, spam. A moderator's removal can only record one of those four (the stored reason has three more values, never a moderator's: a post its author hid, a comment waiting for its reporter's approval, a comment its post's reporter removed; [Safety and source protection](safety.md)), so the software cannot record a removal for a viewpoint. A removed post leaves a notice naming the rule. A post reported as false or misleading is checked again and may be given context, never removed (above, "Where a post comes from"). Moderators (role `MODERATOR` or `ADMIN`, set with `npm run account:role`) work from `/moderation`; every decision needs a written reason, which is published on `/flags`. The rules are on `/help#rules`.

## Brakes on flooding and on automation

`src/lib/moderation/limits.ts` and `src/lib/moderation/spam.ts`. Every limit is far above what a person does by hand.

- **Counted from the database** (they survive a restart): 60 posts and replies an hour, 120 messages an hour, 30 new conversations a day, 40 uploads an hour, 20 flags a day.
- **Counted in the server's memory** (nothing is written anywhere; forgotten on restart): 15 posts or replies in a minute, 30 messages in a minute, 300 likes, 60 reposts, 100 follows and 60 blocks an hour, 60 settings changes an hour, 3 data downloads, 30 evidence files and 5 searches for friends a day, 5 complaints an hour from one account or connection, 5 sign-in links an hour to one address and 20 from one connection.
- **An account made today** may post, follow and start conversations a third as much.
- **The same words again and again**: a third identical post in ten minutes is refused (a few short words, such as "Thanks", may repeat six times; a post with a file is never "the same" as another, since three clips of one event may share a caption).
- **Before sign-in** there is no person to count, so a connection is. Its address is never stored: it is turned into a key with a secret made when the server starts, and only that key is held, in memory, for at most an hour. The sign-in form also has a field no person sees or fills.
- **Once, not over and over**: a like, a repost and a follow tell the person they concern once.
- Not used: a CAPTCHA. The ones that work load another company's script on every sign-in.

## Feedback

Anyone, signed in or not, can tell the people who run Prosophic what is broken, missing or wanted: `/feedback`, linked from the foot of every page, the account menu and the You screen in the app (`src/lib/site/feedback.ts`).

- **Private.** Feedback is never shown on the site. Only an administrator reads it, at `/feedback/inbox` (to anyone else that page does not exist): new feedback, feedback dealt with, and a Delete button. Moderators do not see it. It is not how a post is reported: that is Report on the post, which is public.
- **What is kept**: the words, the kind (a problem, an idea, something liked, something else), the page the person came from (the path only), whether it was written in the app or on the website, and who wrote it if they were signed in. A visitor may leave an email address to be answered at. No IP address, nothing about the device.
- **Brakes**: 10 a day from one account; 60 an hour from all visitors together; a field no person sees, which drops what a program sends.
- **Not kept for ever**: deleted 90 days after it is marked as dealt with, and after 365 days whatever its state (the hourly tidy-up). Deleting an account deletes the feedback it sent.
- **Becoming an administrator**: there is no page for it, on purpose. From the server: `npm run account:role -- <username or email> ADMIN` (or `MODERATOR`, or `USER` to take it away).
