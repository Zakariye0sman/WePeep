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
    "topicId" TEXT,
    "parentId" TEXT,
    "rootId" TEXT,
    "challengesClaimId" TEXT,
    "visibilityScore" REAL NOT NULL DEFAULT 0,
    "rankingVersion" INTEGER NOT NULL DEFAULT 1,
    "rankedAt" DATETIME,
    "removedAt" DATETIME,
    "removalReason" TEXT,
    "removalNote" TEXT,
    "removedById" TEXT,
    "editedAt" DATETIME,
    CONSTRAINT "Post_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "Topic" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_rootId_fkey" FOREIGN KEY ("rootId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Post_challengesClaimId_fkey" FOREIGN KEY ("challengesClaimId") REFERENCES "Claim" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Post_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Post" ("authorId", "body", "challengesClaimId", "clientId", "createdAt", "editedAt", "eventAt", "headline", "id", "locationId", "parentId", "preciseLatitude", "preciseLocationOptIn", "preciseLongitude", "rankedAt", "rankingVersion", "removalNote", "removalReason", "removedAt", "removedById", "rootId", "topicId", "type", "updatedAt", "visibilityScore") SELECT "authorId", "body", "challengesClaimId", "clientId", "createdAt", "editedAt", "eventAt", "headline", "id", "locationId", "parentId", "preciseLatitude", "preciseLocationOptIn", "preciseLongitude", "rankedAt", "rankingVersion", "removalNote", "removalReason", "removedAt", "removedById", "rootId", "topicId", "type", "updatedAt", "visibilityScore" FROM "Post";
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
CREATE UNIQUE INDEX "Post_authorId_clientId_key" ON "Post"("authorId", "clientId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

