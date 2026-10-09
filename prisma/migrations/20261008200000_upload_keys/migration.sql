-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN "clientKey" TEXT;

-- CreateIndex
CREATE INDEX "MediaAsset_uploaderId_clientKey_idx" ON "MediaAsset"("uploaderId", "clientKey");

