-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'FOOTAGE_CREDITED';
ALTER TYPE "NotificationKind" ADD VALUE 'CREDITED_ORIGINAL';

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "framesAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MediaFrame" (
    "mediaId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "hash" BIGINT NOT NULL,

    CONSTRAINT "MediaFrame_pkey" PRIMARY KEY ("mediaId","position")
);

-- CreateTable
CREATE TABLE "NearCopy" (
    "id" TEXT NOT NULL,
    "copyId" TEXT NOT NULL,
    "originalId" TEXT NOT NULL,
    "matched" INTEGER NOT NULL,
    "frames" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "same" BOOLEAN,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,

    CONSTRAINT "NearCopy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NearCopy_decidedAt_idx" ON "NearCopy"("decidedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NearCopy_copyId_originalId_key" ON "NearCopy"("copyId", "originalId");

-- AddForeignKey
ALTER TABLE "MediaFrame" ADD CONSTRAINT "MediaFrame_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NearCopy" ADD CONSTRAINT "NearCopy_copyId_fkey" FOREIGN KEY ("copyId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NearCopy" ADD CONSTRAINT "NearCopy_originalId_fkey" FOREIGN KEY ("originalId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NearCopy" ADD CONSTRAINT "NearCopy_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "MediaFrame" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NearCopy" ENABLE ROW LEVEL SECURITY;
