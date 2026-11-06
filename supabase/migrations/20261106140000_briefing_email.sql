-- The daily briefing by email, for someone who asks for it in Settings (the owner, 6 November 2026, as Nextdoor, Substack
-- and Medium send theirs): each email has a link that stops it.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "briefingEmail" BOOLEAN NOT NULL DEFAULT false;
