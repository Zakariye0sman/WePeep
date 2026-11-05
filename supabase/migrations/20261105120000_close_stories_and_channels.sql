-- Stories (with their highlights, close friends and story polls) and broadcast channels are closed (the owner,
-- 5 November 2026, from the review of what the app had twice over: a story was a clip that went after a day, and a
-- channel what following a reporter already is). Their tables go, and a message's note of the story it answered.
-- The two kinds of notification they made stay in the enum (taking a value out of a Postgres enum means remaking the
-- type) but are never made now, and those already made are deleted, as there is nothing left for them to open.

DROP TABLE IF EXISTS "StoryVote", "StorySeen", "StoryLike" CASCADE;
DROP TABLE IF EXISTS "Story" CASCADE;
DROP TABLE IF EXISTS "Highlight", "CloseFriend" CASCADE;
DROP TABLE IF EXISTS "ChannelReaction", "ChannelMessage", "ChannelMember", "Channel" CASCADE;

ALTER TABLE "Message" DROP COLUMN IF EXISTS "storyId";

DELETE FROM "Notification" WHERE "kind" IN ('STORY_LIKE', 'CHANNEL_POST');
