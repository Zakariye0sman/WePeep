-- A local issue marked fixed by its reporter (the owner, 7 November 2026, as Nextdoor and FixMyStreet do): "Fixed" on it
-- and on the map, and the people who saw it too, or saved it, are told.

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'ISSUE_FIXED';

-- AlterTable
ALTER TABLE "Post" ADD COLUMN "fixedAt" TIMESTAMP(3);
