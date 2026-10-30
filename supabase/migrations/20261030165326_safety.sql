-- CreateEnum
CREATE TYPE "ComplaintKind" AS ENUM ('SHOWN_IN_IT', 'PRIVACY', 'DEFAMATION', 'RIGHT_OF_REPLY');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('OPEN', 'DONE', 'DECLINED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'PANIC';
ALTER TYPE "NotificationKind" ADD VALUE 'EMERGENCY_CONTACT';
ALTER TYPE "NotificationKind" ADD VALUE 'COMMENT_WAITING';
ALTER TYPE "NotificationKind" ADD VALUE 'BLUR_ASKED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RemovalReason" ADD VALUE 'HIDDEN';
ALTER TYPE "RemovalReason" ADD VALUE 'PENDING';
ALTER TYPE "RemovalReason" ADD VALUE 'BY_REPORTER';

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "anonymous" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "placeShownAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "anonymousByDefault" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "approveComments" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "defaultFeed" TEXT,
ADD COLUMN     "hiddenCommentWords" TEXT,
ADD COLUMN     "hideUnverified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "limitsUntil" TIMESTAMP(3),
ADD COLUMN     "panicHide" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "panicSignOut" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "panicTell" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "placeDelayMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "quietFrom" INTEGER,
ADD COLUMN     "quietTo" INTEGER,
ADD COLUMN     "quietZone" TEXT;

-- CreateTable
CREATE TABLE "EmergencyContact" (
    "userId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmergencyContact_pkey" PRIMARY KEY ("userId","contactId")
);

-- CreateTable
CREATE TABLE "Restrict" (
    "restricterId" TEXT NOT NULL,
    "restrictedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Restrict_pkey" PRIMARY KEY ("restricterId","restrictedId")
);

-- CreateTable
CREATE TABLE "Complaint" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "kind" "ComplaintKind" NOT NULL,
    "name" TEXT NOT NULL,
    "contact" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "replyText" TEXT,
    "status" "ComplaintStatus" NOT NULL DEFAULT 'OPEN',
    "decision" TEXT,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmergencyContact_contactId_idx" ON "EmergencyContact"("contactId");

-- CreateIndex
CREATE INDEX "Restrict_restrictedId_idx" ON "Restrict"("restrictedId");

-- CreateIndex
CREATE INDEX "Complaint_status_createdAt_idx" ON "Complaint"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Complaint_postId_idx" ON "Complaint"("postId");

-- AddForeignKey
ALTER TABLE "EmergencyContact" ADD CONSTRAINT "EmergencyContact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmergencyContact" ADD CONSTRAINT "EmergencyContact_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Restrict" ADD CONSTRAINT "Restrict_restricterId_fkey" FOREIGN KEY ("restricterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Restrict" ADD CONSTRAINT "Restrict_restrictedId_fkey" FOREIGN KEY ("restrictedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "EmergencyContact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Restrict" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Complaint" ENABLE ROW LEVEL SECURITY;
