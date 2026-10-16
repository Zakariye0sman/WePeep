-- Pictures and videos that show injury, violence or death, covered until the reader chooses to see them (16 October 2026).
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "coverId" TEXT,
    "website" TEXT,
    "pinnedPostId" TEXT,
    "showPlace" BOOLEAN NOT NULL DEFAULT true,
    "searchable" BOOLEAN NOT NULL DEFAULT true,
    "repliesFrom" TEXT NOT NULL DEFAULT 'EVERYONE',
    "mentionsFrom" TEXT NOT NULL DEFAULT 'EVERYONE',
    "readReceipts" BOOLEAN NOT NULL DEFAULT true,
    "showActive" BOOLEAN NOT NULL DEFAULT true,
    "showFollows" BOOLEAN NOT NULL DEFAULT true,
    "lastActiveAt" DATETIME,
    "mutedNotifications" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "coverSensitive" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "User_homeLocationId_fkey" FOREIGN KEY ("homeLocationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_avatarId_fkey" FOREIGN KEY ("avatarId") REFERENCES "MediaAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_coverId_fkey" FOREIGN KEY ("coverId") REFERENCES "MediaAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_pinnedPostId_fkey" FOREIGN KEY ("pinnedPostId") REFERENCES "Post" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_User" ("avatarId", "bio", "coverId", "createdAt", "displayName", "email", "emailVerified", "homeLocationId", "id", "image", "lastActiveAt", "mentionsFrom", "messagesFrom", "mutedNotifications", "name", "onboardedAt", "pinnedPostId", "readReceipts", "repliesFrom", "role", "searchable", "showActive", "showFollows", "showPlace", "termsAcceptedAt", "termsVersion", "updatedAt", "username", "website") SELECT "avatarId", "bio", "coverId", "createdAt", "displayName", "email", "emailVerified", "homeLocationId", "id", "image", "lastActiveAt", "mentionsFrom", "messagesFrom", "mutedNotifications", "name", "onboardedAt", "pinnedPostId", "readReceipts", "repliesFrom", "role", "searchable", "showActive", "showFollows", "showPlace", "termsAcceptedAt", "termsVersion", "updatedAt", "username", "website" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_avatarId_key" ON "User"("avatarId");
CREATE UNIQUE INDEX "User_coverId_key" ON "User"("coverId");
CREATE UNIQUE INDEX "User_pinnedPostId_key" ON "User"("pinnedPostId");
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
    "sensitive" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_rootId_fkey" FOREIGN KEY ("rootId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_challengesClaimId_fkey" FOREIGN KEY ("challengesClaimId") REFERENCES "Claim" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_quoteOfId_fkey" FOREIGN KEY ("quoteOfId") REFERENCES "Post" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Post" ("authorId", "body", "challengesClaimId", "clientId", "clip", "createdAt", "editedAt", "eventAt", "headline", "id", "locationId", "parentId", "preciseLabel", "preciseLatitude", "preciseLocationOptIn", "preciseLongitude", "quoteOfId", "quoted", "rankedAt", "rankingVersion", "removalNote", "removalReason", "removedAt", "removedById", "rootId", "topicId", "type", "updatedAt", "views", "visibilityScore") SELECT "authorId", "body", "challengesClaimId", "clientId", "clip", "createdAt", "editedAt", "eventAt", "headline", "id", "locationId", "parentId", "preciseLabel", "preciseLatitude", "preciseLocationOptIn", "preciseLongitude", "quoteOfId", "quoted", "rankedAt", "rankingVersion", "removalNote", "removalReason", "removedAt", "removedById", "rootId", "topicId", "type", "updatedAt", "views", "visibilityScore" FROM "Post";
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

