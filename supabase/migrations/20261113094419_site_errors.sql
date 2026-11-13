-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'SITE_ERROR';

-- CreateTable
CREATE TABLE "SiteError" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "toldAt" TIMESTAMP(3),

    CONSTRAINT "SiteError_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteError_key_key" ON "SiteError"("key");

-- CreateIndex
CREATE INDEX "SiteError_lastAt_idx" ON "SiteError"("lastAt");

ALTER TABLE "SiteError" ENABLE ROW LEVEL SECURITY;
