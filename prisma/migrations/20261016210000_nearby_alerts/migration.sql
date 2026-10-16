-- Told of reports from one's own place, if one asks to be (16 October 2026).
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
    "nearbyAlerts" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "User_homeLocationId_fkey" FOREIGN KEY ("homeLocationId") REFERENCES "Location" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_avatarId_fkey" FOREIGN KEY ("avatarId") REFERENCES "MediaAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_coverId_fkey" FOREIGN KEY ("coverId") REFERENCES "MediaAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "User_pinnedPostId_fkey" FOREIGN KEY ("pinnedPostId") REFERENCES "Post" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_User" ("avatarId", "bio", "coverId", "coverSensitive", "createdAt", "displayName", "email", "emailVerified", "homeLocationId", "id", "image", "lastActiveAt", "mentionsFrom", "messagesFrom", "mutedNotifications", "name", "onboardedAt", "pinnedPostId", "readReceipts", "repliesFrom", "role", "searchable", "showActive", "showFollows", "showPlace", "termsAcceptedAt", "termsVersion", "updatedAt", "username", "website") SELECT "avatarId", "bio", "coverId", "coverSensitive", "createdAt", "displayName", "email", "emailVerified", "homeLocationId", "id", "image", "lastActiveAt", "mentionsFrom", "messagesFrom", "mutedNotifications", "name", "onboardedAt", "pinnedPostId", "readReceipts", "repliesFrom", "role", "searchable", "showActive", "showFollows", "showPlace", "termsAcceptedAt", "termsVersion", "updatedAt", "username", "website" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_avatarId_key" ON "User"("avatarId");
CREATE UNIQUE INDEX "User_coverId_key" ON "User"("coverId");
CREATE UNIQUE INDEX "User_pinnedPostId_key" ON "User"("pinnedPostId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

