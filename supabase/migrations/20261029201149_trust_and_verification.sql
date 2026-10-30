-- CreateEnum
CREATE TYPE "Stance" AS ENUM ('FIRSTHAND', 'ANALYSIS', 'OPINION');

-- CreateEnum
CREATE TYPE "PostStatus" AS ENUM ('VERIFIED', 'UNVERIFIED', 'DISPUTED', 'FALSE');

-- CreateEnum
CREATE TYPE "Verdict" AS ENUM ('VERIFIED', 'DISPUTED', 'FALSE');

-- CreateEnum
CREATE TYPE "VerifierKind" AS ENUM ('REVIEWER', 'COMMUNITY', 'NEWSROOM');

-- CreateEnum
CREATE TYPE "AppealStatus" AS ENUM ('OPEN', 'UPHELD', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'CORROBORATED';
ALTER TYPE "NotificationKind" ADD VALUE 'VERDICT';
ALTER TYPE "NotificationKind" ADD VALUE 'CORRECTION';
ALTER TYPE "NotificationKind" ADD VALUE 'APPEAL_DECIDED';

-- AlterEnum
ALTER TYPE "VoteKind" ADD VALUE 'CORROBORATE';

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN     "capturedDistance" INTEGER,
ADD COLUMN     "capturedInApp" BOOLEAN,
ADD COLUMN     "originalAssetId" TEXT,
ADD COLUMN     "sourceSha256" TEXT;

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "stance" "Stance",
ADD COLUMN     "status" "PostStatus" NOT NULL DEFAULT 'UNVERIFIED',
ADD COLUMN     "statusAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PostRevision" ADD COLUMN     "correction" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "verifierAs" "VerifierKind";

-- AlterTable
ALTER TABLE "Vote" ADD COLUMN     "distance" INTEGER;

-- CreateTable
CREATE TABLE "Verification" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "verifierId" TEXT NOT NULL,
    "kind" "VerifierKind" NOT NULL,
    "verdict" "Verdict" NOT NULL,
    "note" TEXT NOT NULL,
    "sources" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" TIMESTAMP(3),

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Appeal" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AppealStatus" NOT NULL DEFAULT 'OPEN',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Appeal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Verification_postId_createdAt_idx" ON "Verification"("postId", "createdAt");

-- CreateIndex
CREATE INDEX "Appeal_status_createdAt_idx" ON "Appeal"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Appeal_postId_idx" ON "Appeal"("postId");

-- CreateIndex
CREATE INDEX "Post_status_createdAt_idx" ON "Post"("status", "createdAt");

-- CreateIndex
CREATE INDEX "MediaAsset_sourceSha256_idx" ON "MediaAsset"("sourceSha256");

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_originalAssetId_fkey" FOREIGN KEY ("originalAssetId") REFERENCES "MediaAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Verification" ADD CONSTRAINT "Verification_verifierId_fkey" FOREIGN KEY ("verifierId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appeal" ADD CONSTRAINT "Appeal_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appeal" ADD CONSTRAINT "Appeal_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appeal" ADD CONSTRAINT "Appeal_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Verification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Appeal" ENABLE ROW LEVEL SECURITY;

-- Every post's label, worked out once from its claims' badges and any moderator's context, by the same rules as
-- src/lib/posts/status.ts (there are no verifiers' decisions yet). From now on the site keeps it up to date.
UPDATE "Post" p SET "status" = 'FALSE', "statusAt" = CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Claim" c WHERE c."postId" = p."id")
  AND NOT EXISTS (SELECT 1 FROM "Claim" c WHERE c."postId" = p."id" AND c."status" <> 'CONTRADICTED');
UPDATE "Post" p SET "status" = 'DISPUTED', "statusAt" = CURRENT_TIMESTAMP
WHERE p."status" = 'UNVERIFIED'
  AND (p."contextNote" IS NOT NULL OR EXISTS (SELECT 1 FROM "Claim" c WHERE c."postId" = p."id" AND c."status" IN ('DISPUTED', 'CONTRADICTED')));
UPDATE "Post" p SET "status" = 'VERIFIED', "statusAt" = CURRENT_TIMESTAMP
WHERE p."status" = 'UNVERIFIED'
  AND EXISTS (SELECT 1 FROM "Claim" c WHERE c."postId" = p."id" AND c."status" = 'CORROBORATED')
  AND NOT EXISTS (SELECT 1 FROM "Claim" c WHERE c."postId" = p."id" AND c."status" NOT IN ('SUPPORTED', 'CORROBORATED'));
