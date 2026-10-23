-- Messages (lib/messages/index.ts): a message passed on from another conversation says so (forwarded); a place its sender
-- shared (latitude, longitude, placeLabel); and polls in group conversations (ChatPollOption, ChatPollVote). The
-- columns are added in place (SQLite gives the rows already there the default), rather than by building the table again.
ALTER TABLE "Message" ADD COLUMN "forwarded" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Message" ADD COLUMN "latitude" REAL;
ALTER TABLE "Message" ADD COLUMN "longitude" REAL;
ALTER TABLE "Message" ADD COLUMN "placeLabel" TEXT;


-- CreateTable
CREATE TABLE "ChatPollOption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "messageId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    CONSTRAINT "ChatPollOption_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChatPollVote" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("messageId", "userId"),
    CONSTRAINT "ChatPollVote_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ChatPollVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "ChatPollOption" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ChatPollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ChatPollOption_messageId_idx" ON "ChatPollOption"("messageId");

-- CreateIndex
CREATE INDEX "ChatPollVote_optionId_idx" ON "ChatPollVote"("optionId");

