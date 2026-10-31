-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "IncidentNoteKind" ADD VALUE 'SUPPORT';
ALTER TYPE "IncidentNoteKind" ADD VALUE 'OUTCOME';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'BRIEFING';
ALTER TYPE "NotificationKind" ADD VALUE 'IMPACT_RECAP';
ALTER TYPE "NotificationKind" ADD VALUE 'THANKED';
ALTER TYPE "NotificationKind" ADD VALUE 'COMMENT_HELPFUL';
ALTER TYPE "NotificationKind" ADD VALUE 'FIRST_REPORT';
ALTER TYPE "NotificationKind" ADD VALUE 'ASKED_NEARBY';
ALTER TYPE "NotificationKind" ADD VALUE 'CHECK_IN_MISSED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "VoteKind" ADD VALUE 'THANK';
ALTER TYPE "VoteKind" ADD VALUE 'HELPFUL_COMMENT';

-- AlterTable
ALTER TABLE "ChatPollVote" ADD COLUMN     "alerts" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Incident" ADD COLUMN     "memorial" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "asking" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "slowSeconds" INTEGER;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "briefedAt" TIMESTAMP(3),
ADD COLUMN     "briefingHour" INTEGER,
ADD COLUMN     "briefingZone" TEXT,
ADD COLUMN     "recappedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "NotInterested" (
    "userId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotInterested_pkey" PRIMARY KEY ("userId","postId")
);

-- CreateTable
CREATE TABLE "CommunityNote" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "CommunityNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityNoteVote" (
    "noteId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "helpful" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityNoteVote_pkey" PRIMARY KEY ("noteId","userId")
);

-- CreateTable
CREATE TABLE "CheckIn" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "doneAt" TIMESTAMP(3),
    "missedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotInterested_postId_idx" ON "NotInterested"("postId");

-- CreateIndex
CREATE INDEX "CommunityNote_postId_idx" ON "CommunityNote"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityNote_postId_authorId_key" ON "CommunityNote"("postId", "authorId");

-- CreateIndex
CREATE INDEX "CheckIn_userId_doneAt_idx" ON "CheckIn"("userId", "doneAt");

-- CreateIndex
CREATE INDEX "CheckIn_dueAt_idx" ON "CheckIn"("dueAt");

-- AddForeignKey
ALTER TABLE "NotInterested" ADD CONSTRAINT "NotInterested_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotInterested" ADD CONSTRAINT "NotInterested_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNote" ADD CONSTRAINT "CommunityNote_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNote" ADD CONSTRAINT "CommunityNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNoteVote" ADD CONSTRAINT "CommunityNoteVote_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "CommunityNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNoteVote" ADD CONSTRAINT "CommunityNoteVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CheckIn" ADD CONSTRAINT "CheckIn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "NotInterested" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CommunityNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CommunityNoteVote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CheckIn" ENABLE ROW LEVEL SECURITY;
