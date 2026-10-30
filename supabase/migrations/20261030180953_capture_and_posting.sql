-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'COLLAB_INVITE';
ALTER TYPE "NotificationKind" ADD VALUE 'COLLAB_ACCEPTED';

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "words" JSONB;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "footageFrom" "Audience" NOT NULL DEFAULT 'EVERYONE';

-- CreateTable
CREATE TABLE "PostCollaborator" (
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),

    CONSTRAINT "PostCollaborator_pkey" PRIMARY KEY ("postId","userId")
);

-- CreateIndex
CREATE INDEX "PostCollaborator_userId_acceptedAt_idx" ON "PostCollaborator"("userId", "acceptedAt");

-- AddForeignKey
ALTER TABLE "PostCollaborator" ADD CONSTRAINT "PostCollaborator_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostCollaborator" ADD CONSTRAINT "PostCollaborator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PostCollaborator" ENABLE ROW LEVEL SECURITY;
