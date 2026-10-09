-- AlterTable
ALTER TABLE "ConversationMember" ADD COLUMN "acceptedAt" DATETIME;
ALTER TABLE "ConversationMember" ADD COLUMN "clearedAt" DATETIME;
ALTER TABLE "ConversationMember" ADD COLUMN "declinedAt" DATETIME;
ALTER TABLE "ConversationMember" ADD COLUMN "mutedAt" DATETIME;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Message" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "sharedUrl" TEXT,
    "sharedTitle" TEXT,
    "sharedSource" TEXT,
    "sharedPostId" TEXT,
    "mediaId" TEXT,
    "replyToId" TEXT,
    "removedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_sharedPostId_fkey" FOREIGN KEY ("sharedPostId") REFERENCES "Post" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Message_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Message_replyToId_fkey" FOREIGN KEY ("replyToId") REFERENCES "Message" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Message" ("body", "conversationId", "createdAt", "id", "mediaId", "removedAt", "senderId", "sharedPostId", "sharedSource", "sharedTitle", "sharedUrl") SELECT "body", "conversationId", "createdAt", "id", "mediaId", "removedAt", "senderId", "sharedPostId", "sharedSource", "sharedTitle", "sharedUrl" FROM "Message";
DROP TABLE "Message";
ALTER TABLE "new_Message" RENAME TO "Message";
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");
CREATE INDEX "Message_senderId_createdAt_idx" ON "Message"("senderId", "createdAt");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "emailVerified" DATETIME,
    "name" TEXT,
    "image" TEXT,
    "username" TEXT,
    "displayName" TEXT,
    "bio" TEXT,
    "role" TEXT NOT NULL DEFAULT 'USER',
    "homeLocationId" TEXT,
    "termsVersion" TEXT,
    "termsAcceptedAt" DATETIME,
    "onboardedAt" DATETIME,
    "messagesFrom" TEXT NOT NULL DEFAULT 'EVERYONE',
    "avatarId" TEXT,
    "showPlace" BOOLEAN NOT NULL DEFAULT true,
    "searchable" BOOLEAN NOT NULL DEFAULT true,
    "repliesFrom" TEXT NOT NULL DEFAULT 'EVERYONE',
    "mentionsFrom" TEXT NOT NULL DEFAULT 'EVERYONE',
    "readReceipts" BOOLEAN NOT NULL DEFAULT true,
    "showActive" BOOLEAN NOT NULL DEFAULT true,
    "lastActiveAt" DATETIME,
    "mutedNotifications" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "User_homeLocationId_fkey" FOREIGN KEY ("homeLocationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_avatarId_fkey" FOREIGN KEY ("avatarId") REFERENCES "MediaAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_User" ("bio", "createdAt", "displayName", "email", "emailVerified", "homeLocationId", "id", "image", "messagesFrom", "name", "onboardedAt", "role", "termsAcceptedAt", "termsVersion", "updatedAt", "username") SELECT "bio", "createdAt", "displayName", "email", "emailVerified", "homeLocationId", "id", "image", "messagesFrom", "name", "onboardedAt", "role", "termsAcceptedAt", "termsVersion", "updatedAt", "username" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_avatarId_key" ON "User"("avatarId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;


-- Every conversation that exists already is in its members' inboxes: only a conversation started from now on, by
-- someone its other member does not follow, waits as a request. (The time is the conversation's own, as stored.)
UPDATE "ConversationMember" SET "acceptedAt" = (SELECT "createdAt" FROM "Conversation" WHERE "Conversation"."id" = "ConversationMember"."conversationId");
