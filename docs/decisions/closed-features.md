# Features that were closed

Parts of Prosophic the owner had taken out, and what was kept of them.

## The Debate section is closed

The owner closed it on 8 October 2026 ("remove the debate feature on the site and the app"). What that means in the code:

- **Gone:** the `/debate` page (an old link goes Home), "Debate" in the website's menu and the app's tabs (Clips has its tab), the fourth kind of post in the editor, topics (choosing one, following one, finding one in search, being offered one when setting up an account), the "Debate" filter on a place's page, and "Discuss this story" on the News page.
- **Refused:** a new post of its own cannot be of that kind (`src/lib/posts/input.ts`): a post is a report, footage or a local issue.
- **Kept:** replies, comments and challenges to a claim, which are the discussion under a post and were never the section. A reply is still stored under the old kind's name (`REPLY_TYPE = "DEBATE"`), so nothing in the database changed. The few posts made in the section while it was open are still on their authors' profiles, in search and in Following, labelled "Discussion". The `Topic` table and `Follow.topicId` are still in the data model, unused; nothing was deleted from anyone's account.

## Stories and broadcast channels are closed

The owner closed them on 5 November 2026, from a review of what the app had twice over: a story was a clip that went after a day (and an event page is the live record of something happening), and a broadcast channel was what following a reporter already is.

- **Gone:** stories (the Inbox's row, the camera's story mode and words-only stories, duets, rings on profile pictures, likes, polls and questions on them), highlights, close friends (only stories used them), and broadcast channels (`/you/channel`, `/u/<username>/channel`, their updates and reactions). Their tables are dropped by `supabase/migrations/20261105120000_close_stories_and_channels.sql`, with a message's note of the story it answered.
- **Kept:** notes above the Inbox (a line for a day, `src/lib/social/notes.ts`), clips, communities, group chats.
- **In the enum still:** the notification kinds `STORY_LIKE` and `CHANNEL_POST` (taking a value out of a Postgres enum means remaking the type); never made now, and those made before were deleted.
- The old feature page is in the history before that day (`docs/features/stories.md`).

## Thanks and helpful votes on comments are closed

The owner, 5 November 2026, from the same review (nine kinds of reaction were too many): a post keeps a like and "I saw this too" (no like on a tragedy, as before), and the emoji are one set (`src/lib/site/emoji.ts`: 👍 ❤️ 🙏 😮 😢 👏, no laughing face, for messages' reactions and comments' quick emoji). Gone: "Thank the reporter" and the "Helpful in the comments" badge and votes, with the comments they put first, and thanks in the weekly recap. Their votes and notifications are deleted (`supabase/migrations/20261105130000_fewer_reactions.sql`); the kinds `THANK`, `HELPFUL_COMMENT`, `THANKED` and `COMMENT_HELPFUL` stay in their enums, never used.

## One Help page; setting up is three steps

The owner, 5 November 2026, from the same review ("Explanations spread over six places ... One Help page, and onboarding trimmed to name, place and topics"). `/help` holds How it works (with how labels work), Staying safe, How to report and the Rules (`src/components/help/`); `/how-it-works`, `/learn` and `/rules` go to it, an old link's own anchor kept. Setting up is the name, the place and the topics; the profile, staying safe, labels and follow steps are gone, what they held being in Settings, on Help and on Discover (`docs/features/accounts-and-settings.md`).
