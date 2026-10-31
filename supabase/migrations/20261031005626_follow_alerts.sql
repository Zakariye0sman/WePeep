-- AlterTable
ALTER TABLE "ChatPollVote" DROP COLUMN "alerts";

-- AlterTable
ALTER TABLE "Follow" ADD COLUMN     "alerts" BOOLEAN NOT NULL DEFAULT false;
