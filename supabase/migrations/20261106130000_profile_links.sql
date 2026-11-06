-- More than one link on a profile (the owner, 6 November 2026, as Instagram allows five): the website stays the first,
-- and up to four more are kept after it.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "links" TEXT[] DEFAULT ARRAY[]::TEXT[];
