-- Translating posts (lib/posts/translation.ts): the language a post is in, as the AI told it, and the translations made for readers.

-- AlterTable
ALTER TABLE "Post" ADD COLUMN "language" TEXT;

-- CreateTable
CREATE TABLE "PostTranslation" (
    "postId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "headline" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("postId", "language"),
    CONSTRAINT "PostTranslation_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

