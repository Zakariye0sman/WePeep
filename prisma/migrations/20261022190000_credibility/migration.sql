-- Credibility (22 October 2026): a post says when its pictures or videos were made or changed with AI, and can carry
-- context a moderator added after it was reported as false or misleading. Written by hand as ADD COLUMNs, so the Post
-- table is not rebuilt (Prisma's own script would copy it whole for the first column). FlagKind gains MISLEADING and
-- NotificationKind CONTEXT_ADDED: enums are plain text in SQLite, so nothing changes for them here.
ALTER TABLE "Post" ADD COLUMN "aiMade" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Post" ADD COLUMN "contextNote" TEXT;
ALTER TABLE "Post" ADD COLUMN "contextAt" DATETIME;
