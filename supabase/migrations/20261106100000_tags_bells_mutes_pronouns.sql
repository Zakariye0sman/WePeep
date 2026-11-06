-- What other apps have (the owner, 5 November 2026): following a hashtag (Follow.tag), the bell for a person's posts
-- (FOLLOWED_POSTED; Follow.alerts, which places already used), notifications turned off for one post (PostMute),
-- pronouns, how often a display name changed ("About this account"), and asking for a check mark (a kind of feedback).

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'FOLLOWED_POSTED';
ALTER TYPE "FeedbackKind" ADD VALUE 'VERIFICATION';

-- AlterTable
ALTER TABLE "Follow" ADD COLUMN "tag" TEXT;

ALTER TABLE "User" ADD COLUMN "pronouns" TEXT,
ADD COLUMN "nameChanges" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "nameChangedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PostMute" (
    "userId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostMute_pkey" PRIMARY KEY ("userId","postId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Follow_followerId_tag_key" ON "Follow"("followerId", "tag");
CREATE INDEX "PostMute_postId_idx" ON "PostMute"("postId");

-- AddForeignKey
ALTER TABLE "PostMute" ADD CONSTRAINT "PostMute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PostMute" ADD CONSTRAINT "PostMute_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-level security on, with no policies: Supabase's Data API reads nothing of it (docs/running/database.md)
ALTER TABLE "PostMute" ENABLE ROW LEVEL SECURITY;
