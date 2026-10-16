-- Polls (a question with two to four answers, each person answering once) and quote posts (a post shown inside another), 16 October 2026.
-- CreateTable
CREATE TABLE "Poll" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "postId" TEXT NOT NULL,
    "closesAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Poll_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PollOption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pollId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    CONSTRAINT "PollOption_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PollVote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pollId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "Poll" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PollVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "PollOption" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Post" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "clientId" TEXT,
    "headline" TEXT,
    "body" TEXT NOT NULL,
    "clip" BOOLEAN NOT NULL DEFAULT false,
    "eventAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "locationId" TEXT,
    "preciseLocationOptIn" BOOLEAN NOT NULL DEFAULT false,
    "preciseLatitude" REAL,
    "preciseLongitude" REAL,
    "preciseLabel" TEXT,
    "topicId" TEXT,
    "parentId" TEXT,
    "rootId" TEXT,
    "challengesClaimId" TEXT,
    "visibilityScore" REAL NOT NULL DEFAULT 0,
    "views" INTEGER NOT NULL DEFAULT 0,
    "rankingVersion" INTEGER NOT NULL DEFAULT 1,
    "rankedAt" DATETIME,
    "removedAt" DATETIME,
    "removalReason" TEXT,
    "removalNote" TEXT,
    "removedById" TEXT,
    "editedAt" DATETIME,
    "quoteOfId" TEXT,
    "quoted" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_rootId_fkey" FOREIGN KEY ("rootId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_challengesClaimId_fkey" FOREIGN KEY ("challengesClaimId") REFERENCES "Claim" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_quoteOfId_fkey" FOREIGN KEY ("quoteOfId") REFERENCES "Post" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Post" ("authorId", "body", "challengesClaimId", "clientId", "clip", "createdAt", "editedAt", "eventAt", "headline", "id", "locationId", "parentId", "preciseLabel", "preciseLatitude", "preciseLocationOptIn", "preciseLongitude", "rankedAt", "rankingVersion", "removalNote", "removalReason", "removedAt", "removedById", "rootId", "topicId", "type", "updatedAt", "views", "visibilityScore") SELECT "authorId", "body", "challengesClaimId", "clientId", "clip", "createdAt", "editedAt", "eventAt", "headline", "id", "locationId", "parentId", "preciseLabel", "preciseLatitude", "preciseLocationOptIn", "preciseLongitude", "rankedAt", "rankingVersion", "removalNote", "removalReason", "removedAt", "removedById", "rootId", "topicId", "type", "updatedAt", "views", "visibilityScore" FROM "Post";
DROP TABLE "Post";
ALTER TABLE "new_Post" RENAME TO "Post";
CREATE INDEX "Post_type_createdAt_idx" ON "Post"("type", "createdAt");
CREATE INDEX "Post_clip_createdAt_idx" ON "Post"("clip", "createdAt");
CREATE INDEX "Post_visibilityScore_idx" ON "Post"("visibilityScore");
CREATE INDEX "Post_locationId_createdAt_idx" ON "Post"("locationId", "createdAt");
CREATE INDEX "Post_topicId_visibilityScore_idx" ON "Post"("topicId", "visibilityScore");
CREATE INDEX "Post_authorId_createdAt_idx" ON "Post"("authorId", "createdAt");
CREATE INDEX "Post_parentId_createdAt_idx" ON "Post"("parentId", "createdAt");
CREATE INDEX "Post_rootId_idx" ON "Post"("rootId");
CREATE INDEX "Post_quoteOfId_idx" ON "Post"("quoteOfId");
CREATE UNIQUE INDEX "Post_authorId_clientId_key" ON "Post"("authorId", "clientId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Poll_postId_key" ON "Poll"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "PollOption_pollId_position_key" ON "PollOption"("pollId", "position");

-- CreateIndex
CREATE INDEX "PollVote_optionId_idx" ON "PollVote"("optionId");

-- CreateIndex
CREATE INDEX "PollVote_userId_idx" ON "PollVote"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PollVote_pollId_userId_key" ON "PollVote"("pollId", "userId");

