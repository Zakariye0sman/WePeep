-- Notes above the Inbox are closed (the owner, 7 November 2026, from the review of what the app does not need: the last
-- line of status left after stories, and the Inbox shows who is here now already). Their two columns go.

-- AlterTable
ALTER TABLE "User" DROP COLUMN IF EXISTS "note", DROP COLUMN IF EXISTS "noteAt";
