-- CreateTable
CREATE TABLE "PartialUpload" (
    "id" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "have" INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartialUpload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PartialUpload_createdAt_idx" ON "PartialUpload"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PartialUpload_uploaderId_clientKey_key" ON "PartialUpload"("uploaderId", "clientKey");

-- AddForeignKey
ALTER TABLE "PartialUpload" ADD CONSTRAINT "PartialUpload_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PartialUpload" ENABLE ROW LEVEL SECURITY;
