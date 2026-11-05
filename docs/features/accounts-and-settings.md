# Accounts and settings

Signing in, setting up, several accounts on one phone, and the Settings page.

## The sign-in page

Laid out the way people know from other sites: on a wide screen the logo, a line about what the site is and what is on it today on the left, and the form on the right, with "Create new account" under it; on a phone the form comes first. There is no bar above it, and the policy links are at the bottom. What appears beside the form is real: current headlines the News page holds and photos members posted. With neither, nothing is shown there.

## Sign in with Apple

"Continue with Apple" is built and appears on the sign-in page once the site has been given what Apple needs (`src/lib/accounts/apple.ts`, `src/auth.ts`). Until then it is not shown: the page offers only what works.

- **What it takes** (the owner's, at developer.apple.com; an Apple Developer account is US$99 a year):
  1. An **App ID** with "Sign in with Apple" switched on (Identifiers, App IDs).
  2. A **Services ID**, for example `com.prosophic.signin`, with "Sign in with Apple" configured: domain `prosophic.com`, return address `https://prosophic.com/api/auth/callback/apple`. This is `AUTH_APPLE_ID`.
  3. A **key** with "Sign in with Apple" switched on (Keys). Apple lets it be downloaded once, as a `.p8` file: keep it somewhere safe and outside this folder. Its ID is `AUTH_APPLE_KEY_ID`; the file's path (or its text) is `AUTH_APPLE_KEY`.
  4. The **Team ID** (Membership details): `AUTH_APPLE_TEAM_ID`.
  Put the four in `.env.production.local`, then `npm run live:build` and `npm run live:restart`.
- **No secret to renew.** Apple gives a site no fixed secret: the site signs a short-lived token with that key. It is made here when needed and made again every month, so nothing runs out.
- **Only the email address is asked for**, not the person's name. With Apple's "Hide My Email" the site gets the private address Apple makes, and nothing else. Someone who already has an account under the same address (from an emailed link or Google) reaches that same account.
- **It works only over https, at an address registered with Apple**: it cannot be tried on `localhost`. What the site asks Apple for has been checked (the right address, `scope=email`, the answer posted back); a whole sign-in through Apple has not been run, because there are no Apple credentials yet.
- Apple posts its answer back from apple.com, so the three short-lived cookies that tie the answer to the sign-in are marked to be sent with it (`sameSite: none`). The session cookie is not.

## Setting up a new account

Seven short steps after the first sign-in (`src/lib/accounts/onboarding.ts`, `src/app/welcome/`), the first required and the rest skippable; whoever leaves part-way picks up again from Home ("Finish setting up").

1. **Your name**: the username (a pseudonym is fine), an optional display name, and agreeing to the Terms.
2. **Your profile**: a picture (saved as it is chosen, stripped of its hidden details like any upload), a line about yourself, and who can send you private messages.
3. **Staying safe** (back since 29 October 2026, the owner's spec: "guide new users through [Safety and source protection] during onboarding"): what Prosophic always does (hidden details taken out of every file, only the town or neighbourhood shown, faces blurred if asked, nobody shown who looked), and three choices: cover pictures of injury, violence or death; show one's place on one's profile (off unless chosen); Calm mode. It used to repeat How it works, and was taken out on 22 October 2026; it is back with choices of its own.
4. **How labels work** (the spec's "How verification works"): the four labels and what they mean, that likes never change one, "I saw this too", and the question before sharing something unconfirmed.
5. **What you watch**: the genres of short video to watch (`src/lib/clips/genres.ts`), each a feed of its own in the clips.
6. **Your place**: Discover opens on it.
7. **Follow**: places and reporters that really have posts.

"How Prosophic works" used to be a step of its own; an old link to it goes to the profile step.

## Several accounts on one phone

(`src/lib/accounts/on-this-phone.ts`, `src/components/accounts/phone-accounts.tsx`; 17 October 2026.) On the You screen, "Accounts on this phone": "Add another account" keeps the account in use signed in, aside, and opens the sign-in for the next; each account kept is a row with "Switch" (or "Continue" when nobody is signed in), and the sign-in page offers "Continue as @name" for them. Five accounts at most on one phone. The account in use is Auth.js's own session cookie; the others are kept in one more cookie, `prosophic.accounts` (`__Secure-` on the live site), holding their sign-in tokens: as secret as the session cookie, and kept the same way (httpOnly, SameSite=Lax, the site's only). Switching swaps the two and moves this phone's notifications (`PushSubscription`, kept with a sign-in) to the account now in use; it ends in a whole new page, so nothing on the screen stays from the account that was in use (an outbox item waits for its own account). Nothing new is stored on the server: a token that no longer names a sign-in still good (signed out, signed out everywhere by the admin portal, the account deleted, expired) is dropped as the cookie is read; nothing is ended as it is read (a page drawn just after a change can see the new cookie with the old sign-in), and a second sign-in kept for one account is left out, ending by itself. "Sign out of @name" signs out the account in use only (the others stay, and the sign-in page offers them); "Sign out of every account on this phone" ends them all. This phone's notifications follow the account in use: switching moves them at once, and each time the app is opened a notification address the browser holds (where the phone allows notifications) is handed to the account signed in (`src/components/settings/push-follows.tsx`), so an account just added is the one told. The Cookie Policy lists the cookie.

## Team accounts for news outlets

The owner's spec: "Team accounts for news outlets, with editor roles" (`TeamMember`, `TeamSubmission`, `TeamLog`, `src/lib/accounts/teams.ts`, `/you/team`). An account that says it is a news outlet (Settings, Profile) can ask people onto its team, by username. Nobody joins without saying yes.

- **Nobody is given the outlet's sign-in.** Each works from their own account, so taking someone off the team ends what they can do at once, and the team log says who published or edited what. Readers see only the outlet.
- **An editor** chooses "Post as" in the editor to publish in the outlet's name, and can edit its posts, with the usual public history of changes.
- **A reporter** writes the same way, and their report goes to the desk, where an editor publishes it or sends it back saying what it needs. Its files are kept while it waits. A report sent back is written again: editors cannot change the words before publishing, only after.
- **Only the outlet's own account** changes the team, and takes down or deletes its posts.
- **Team powers stop at anonymous posts.** A post for an outlet is never anonymous, and no member can open, edit or list one the outlet made itself: that would tell its team which anonymous posts are the outlet's. To protect themselves or a source, a member posts from their own account.
- Replies and scheduled posts are not done for an outlet. A team's members do not share its notifications or messages.

## Settings

`/settings` is the one place for everything a person can change about their own account. Every control on it changes
something real. It is reached from the account menu, from the Settings button on one's own profile, and from the You
screen in the app.

- **Profile**: a picture (`src/lib/accounts/profile.ts`: an upload of theirs, stripped like any other and shown as the small picture the site makes of it; choosing another or removing it deletes the old one), display name, a line about themselves, their place.
- **Privacy**: whether their place is on their profile; whether they are found by a search for people; who may reply to their posts and who may mention them (anyone, only people they follow, nobody); whether others see that they have read a message, and when they were last here. A claim can always be challenged with evidence, whoever may reply (`src/lib/posts/replies.ts`): a person decides who talks under their posts, not whether their claims go unanswered.
- **Notifications**: which kinds they are told about.
- **Messages**: who may start a conversation with them, and the people they have blocked (with Unblock).
- **Wellbeing** (gathered here on 5 November 2026, the owner: "Group them under one 'Wellbeing' section"): Calm mode, using less data, quiet hours (from Notifications), the daily limit and break reminders (on the phone only), a teen's limits as set with their parent (read only), and where Listen (Home) and Reading mode (a long report) are.
- **Appearance**: light or dark (for someone signed in, only here; the You screen has it for someone signed out).
- **Account**: their sign-in email (shown to them only), **sign out everywhere** (signing out of this phone is on the You screen, which knows the other accounts on it) (every session of theirs is ended), **download your data** (`src/lib/accounts/export.ts`, `GET /api/account/export`: one JSON file with everything held about them and nothing that is someone else's; three times a day at most, and the account is told each time), and deleting the account.
