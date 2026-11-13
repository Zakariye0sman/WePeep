-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ComplaintKind" ADD VALUE 'INTIMATE_IMAGE';
ALTER TYPE "ComplaintKind" ADD VALUE 'COPYRIGHT';
ALTER TYPE "ComplaintKind" ADD VALUE 'COUNTER_NOTICE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FlagKind" ADD VALUE 'INTIMATE_IMAGE';
ALTER TYPE "FlagKind" ADD VALUE 'COPYRIGHT';
ALTER TYPE "FlagKind" ADD VALUE 'CHILD_SAFETY';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RemovalReason" ADD VALUE 'INTIMATE_IMAGE';
ALTER TYPE "RemovalReason" ADD VALUE 'COPYRIGHT';
ALTER TYPE "RemovalReason" ADD VALUE 'CHILD_SAFETY';

-- AlterTable
ALTER TABLE "Complaint" ADD COLUMN     "dueAt" TIMESTAMP(3),
ADD COLUMN     "statements" JSONB;

-- CreateTable
CREATE TABLE "ChildSafetyReport" (
    "id" TEXT NOT NULL,
    "postId" TEXT,
    "authorId" TEXT,
    "storageKeys" TEXT[],
    "takenDownById" TEXT,
    "reportNumber" TEXT,
    "reportedAt" TIMESTAMP(3),
    "keepUntil" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChildSafetyReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChildSafetyReport_postId_key" ON "ChildSafetyReport"("postId");

-- CreateIndex
CREATE INDEX "ChildSafetyReport_reportedAt_idx" ON "ChildSafetyReport"("reportedAt");

-- AddForeignKey
ALTER TABLE "ChildSafetyReport" ADD CONSTRAINT "ChildSafetyReport_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ChildSafetyReport" ENABLE ROW LEVEL SECURITY;
