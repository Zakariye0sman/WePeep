-- Scheduled posts (lib/posts/scheduled.ts): what the editor would publish, kept until its time, and the files held for it.

-- CreateTable
CREATE TABLE "ScheduledPost" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "authorId" TEXT NOT NULL,
    "post" JSONB NOT NULL,
    "clientId" TEXT NOT NULL,
    "publishAt" DATETIME NOT NULL,
    "problem" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScheduledPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ScheduledMedia" (
    "scheduledPostId" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,

    PRIMARY KEY ("scheduledPostId", "mediaId"),
    CONSTRAINT "ScheduledMedia_scheduledPostId_fkey" FOREIGN KEY ("scheduledPostId") REFERENCES "ScheduledPost" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ScheduledMedia_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledPost_clientId_key" ON "ScheduledPost"("clientId");

-- CreateIndex
CREATE INDEX "ScheduledPost_authorId_publishAt_idx" ON "ScheduledPost"("authorId", "publishAt");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledMedia_mediaId_key" ON "ScheduledMedia"("mediaId");

