# Features that were closed

Parts of Prosophic the owner had taken out, and what was kept of them.

## The Debate section is closed

The owner closed it on 8 October 2026 ("remove the debate feature on the site and the app"). What that means in the code:

- **Gone:** the `/debate` page (an old link goes Home), "Debate" in the website's menu and the app's tabs (Clips has its tab), the fourth kind of post in the editor, topics (choosing one, following one, finding one in search, being offered one when setting up an account), the "Debate" filter on a place's page, and "Discuss this story" on the News page.
- **Refused:** a new post of its own cannot be of that kind (`src/lib/posts/input.ts`): a post is a report, footage or a local issue.
- **Kept:** replies, comments and challenges to a claim, which are the discussion under a post and were never the section. A reply is still stored under the old kind's name (`REPLY_TYPE = "DEBATE"`), so nothing in the database changed. The few posts made in the section while it was open are still on their authors' profiles, in search and in Following, labelled "Discussion". The `Topic` table and `Follow.topicId` are still in the data model, unused; nothing was deleted from anyone's account.
