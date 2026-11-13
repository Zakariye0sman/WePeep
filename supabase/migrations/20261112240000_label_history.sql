-- Corrections and appeals (the owner, 12 November 2026: "a way for anyone to challenge a label, a visible history of
-- every score change, and a Corrected stamp"): each change of a post's label is kept with why (src/lib/posts/status.ts),
-- and a post that was corrected says so.

-- AlterTable
ALTER TABLE "Post" ADD COLUMN "correctedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LabelChange" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "from" "PostStatus" NOT NULL,
    "to" "PostStatus" NOT NULL,
    "why" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LabelChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabelChange_postId_createdAt_idx" ON "LabelChange"("postId", "createdAt");

-- AddForeignKey
ALTER TABLE "LabelChange" ADD CONSTRAINT "LabelChange_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- (closed to Supabase's Data API, as every other table is: the baseline says why)
ALTER TABLE "LabelChange" ENABLE ROW LEVEL SECURITY;

-- (a post its author already corrected says so)
UPDATE "Post" SET "correctedAt" = corrected."at"
FROM (SELECT "postId", max("replacedAt") AS "at" FROM "PostRevision" WHERE "correction" = true GROUP BY "postId") AS corrected
WHERE "Post"."id" = corrected."postId";
