-- Up to three posts pinned to the top of a profile (the owner, 6 November 2026, as Instagram allows): when a post was
-- pinned is kept on the post itself. The one post each person had pinned stays pinned.

-- AlterTable
ALTER TABLE "Post" ADD COLUMN "pinnedAt" TIMESTAMP(3);

UPDATE "Post" SET "pinnedAt" = CURRENT_TIMESTAMP FROM "User" WHERE "User"."pinnedPostId" = "Post"."id";

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_pinnedPostId_fkey";

-- DropIndex
DROP INDEX "User_pinnedPostId_key";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "pinnedPostId";
