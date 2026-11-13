-- AlterTable
ALTER TABLE "User" ADD COLUMN     "phoneFingerprint" TEXT,
ADD COLUMN     "phoneVerifiedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "User_phoneFingerprint_key" ON "User"("phoneFingerprint");
