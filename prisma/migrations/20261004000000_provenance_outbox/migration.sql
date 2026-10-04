-- AlterTable
ALTER TABLE "Post" ADD COLUMN "clientId" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MediaAsset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "uploaderId" TEXT NOT NULL,
    "postId" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT,
    "mimeType" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationSeconds" REAL,
    "capturedAt" DATETIME,
    "altText" TEXT,
    "metadataStripped" BOOLEAN NOT NULL DEFAULT false,
    "faceBlurRequested" BOOLEAN NOT NULL DEFAULT false,
    "faceBlurApplied" BOOLEAN NOT NULL DEFAULT false,
    "provenance" JSONB,
    "signedBySite" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MediaAsset_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MediaAsset_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_MediaAsset" ("altText", "bytes", "capturedAt", "createdAt", "durationSeconds", "faceBlurApplied", "faceBlurRequested", "height", "id", "kind", "metadataStripped", "mimeType", "originalName", "postId", "sha256", "status", "storageKey", "uploaderId", "width") SELECT "altText", "bytes", "capturedAt", "createdAt", "durationSeconds", "faceBlurApplied", "faceBlurRequested", "height", "id", "kind", "metadataStripped", "mimeType", "originalName", "postId", "sha256", "status", "storageKey", "uploaderId", "width" FROM "MediaAsset";
DROP TABLE "MediaAsset";
ALTER TABLE "new_MediaAsset" RENAME TO "MediaAsset";
CREATE UNIQUE INDEX "MediaAsset_storageKey_key" ON "MediaAsset"("storageKey");
CREATE INDEX "MediaAsset_postId_idx" ON "MediaAsset"("postId");
CREATE INDEX "MediaAsset_sha256_idx" ON "MediaAsset"("sha256");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Post_authorId_clientId_key" ON "Post"("authorId", "clientId");

