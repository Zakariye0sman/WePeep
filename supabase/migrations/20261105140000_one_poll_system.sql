-- One poll system (the owner, 5 November 2026, from the review of what the app had twice over: "Three separate poll
-- systems (posts, chats, stories). One shared system"): a poll in a group's message is a Poll as a post's is, with its
-- answers in PollOption and its votes in PollVote. A post's poll closes; a group's does not, so closesAt may be empty.
-- The polls already asked in groups are moved over, with their answers and votes, and the two tables they had go.

ALTER TABLE "Poll" ALTER COLUMN "postId" DROP NOT NULL;
ALTER TABLE "Poll" ALTER COLUMN "closesAt" DROP NOT NULL;
ALTER TABLE "Poll" ADD COLUMN "messageId" TEXT;
CREATE UNIQUE INDEX "Poll_messageId_key" ON "Poll"("messageId");
ALTER TABLE "Poll" ADD CONSTRAINT "Poll_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "Poll" ("id", "messageId", "createdAt")
  SELECT 'chatpoll_' || m."id", m."id", m."createdAt"
  FROM "Message" m
  WHERE EXISTS (SELECT 1 FROM "ChatPollOption" o WHERE o."messageId" = m."id");

INSERT INTO "PollOption" ("id", "pollId", "position", "text")
  SELECT o."id", 'chatpoll_' || o."messageId", o."position", o."text"
  FROM "ChatPollOption" o;

INSERT INTO "PollVote" ("id", "pollId", "optionId", "userId", "createdAt")
  SELECT 'chatvote_' || v."messageId" || '_' || v."userId", 'chatpoll_' || v."messageId", v."optionId", v."userId", v."createdAt"
  FROM "ChatPollVote" v;

DROP TABLE "ChatPollVote";
DROP TABLE "ChatPollOption";
