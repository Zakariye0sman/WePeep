# Terms, privacy and cookies

The policy pages, and what changes them.

- **The pages.** `/terms`, `/privacy` and `/cookies`, linked from the bottom of every page. They are written to describe what the software does, statement by statement, and several of their numbers are read from the code (how long a session lasts, how long a sign-in link works, when an unposted upload is deleted, the four removal reasons).
- **The facts they quote** are in `src/lib/site/index.ts`: the contact address, the operator's country, `GOVERNING_STATE`, `DATA_LOCATION`, and `TERMS_VERSION` (the date the documents took effect). **Before the site goes live, set `GOVERNING_STATE` and `DATA_LOCATION`, make sure the contact address is a mailbox someone reads, and have the three documents read by a lawyer.** They are careful drafts, not legal advice.
- **Agreeing.** The sign-in page says that signing in means agreeing to the Terms and the Privacy Policy. Choosing a username, the first time, needs a ticked box, and the account records which version was agreed to and when.
- **The notice about cookies** (`src/components/shell/cookie-notice.tsx`) is shown once to each new visitor, at the bottom of the page, with one button. It does not offer "accept" and "reject", because the only cookies are the ones that sign a person in: a visitor who only reads gets no cookie at all (a browser test checks this). If the site ever uses an optional cookie, a real choice belongs there.
- **Deleting an account.** From the person's own profile, after typing their username; or by the operator with `npm run account:delete`. It removes the person and what they made (`src/lib/accounts/deletion.ts`), including their files in storage, and re-rates other people's claims that lose evidence.
- **The hourly tidy-up** (`src/lib/site/housekeeping.ts`, run by the background worker) deletes expired sessions, expired sign-in links, and files uploaded but never posted.
