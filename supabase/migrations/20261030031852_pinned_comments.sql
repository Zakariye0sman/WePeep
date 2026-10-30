-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "pinnedCommentId" TEXT;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_pinnedCommentId_fkey" FOREIGN KEY ("pinnedCommentId") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE;
