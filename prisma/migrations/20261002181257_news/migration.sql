-- CreateTable
CREATE TABLE "NewsSource" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "fetchedAt" DATETIME NOT NULL,
    "articles" JSONB NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "NewsScore" (
    "articleId" TEXT NOT NULL PRIMARY KEY,
    "score" INTEGER NOT NULL,
    "reasons" JSONB NOT NULL,
    "basis" TEXT NOT NULL,
    "scoredAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "NewsState" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" JSONB NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "NewsScore_scoredAt_idx" ON "NewsScore"("scoredAt");
