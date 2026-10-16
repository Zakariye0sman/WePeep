-- Messages: reactions, a sent message's words changed within a quarter of an hour, and disappearing messages (16 October 2026).
-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "disappearById" TEXT;
ALTER TABLE "Conversation" ADD COLUMN "disappearFrom" DATETIME;
ALTER TABLE "Conversation" ADD COLUMN "disappearHours" INTEGER;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN "editedAt" DATETIME;

-- CreateTable
CREATE TABLE "MessageReaction" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("messageId", "userId"),
    CONSTRAINT "MessageReaction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MessageReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "MessageReaction_userId_idx" ON "MessageReaction"("userId");

