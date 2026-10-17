-- Pinned and archived conversations (lib/messages.ts): when each person pinned or archived theirs.

-- AlterTable
ALTER TABLE "ConversationMember" ADD COLUMN "archivedAt" DATETIME;
ALTER TABLE "ConversationMember" ADD COLUMN "pinnedAt" DATETIME;

