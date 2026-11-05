-- The owner's list of 5 November 2026 ("Missing, and worth having"): what it needs kept.
--   - a tip line to newsrooms (Tip), keyword and place alerts (SavedSearch, SEARCH_ALERT), lists that are also starter
--     packs (List, ListMember), an outlet's website proved by a DNS record (User.domainVerified, domainToken), pausing an
--     account (User.pausedAt, and a post out of sight while it is: PAUSED), and lost or found pets, with missing people
--     from official accounts only (Post.appeal, appealClosedAt).

-- AlterEnum
ALTER TYPE "RemovalReason" ADD VALUE 'PAUSED';
ALTER TYPE "NotificationKind" ADD VALUE 'SEARCH_ALERT';
ALTER TYPE "NotificationKind" ADD VALUE 'TIP_RECEIVED';

-- CreateEnum
CREATE TYPE "PostAppeal" AS ENUM ('LOST_PET', 'FOUND_PET', 'MISSING_PERSON');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "domainVerified" TEXT,
ADD COLUMN "domainToken" TEXT,
ADD COLUMN "pausedAt" TIMESTAMP(3);

ALTER TABLE "Post" ADD COLUMN "appeal" "PostAppeal",
ADD COLUMN "appealClosedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SavedSearch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "words" TEXT NOT NULL DEFAULT '',
    "locationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "List" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "about" TEXT,
    "public" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "List_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ListMember" (
    "listId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListMember_pkey" PRIMARY KEY ("listId","userId")
);

CREATE TABLE "Tip" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "contact" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "Tip_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SavedSearch_userId_idx" ON "SavedSearch"("userId");
CREATE INDEX "List_ownerId_idx" ON "List"("ownerId");
CREATE INDEX "ListMember_userId_idx" ON "ListMember"("userId");
CREATE INDEX "Tip_outletId_createdAt_idx" ON "Tip"("outletId", "createdAt");

-- AddForeignKey
ALTER TABLE "SavedSearch" ADD CONSTRAINT "SavedSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedSearch" ADD CONSTRAINT "SavedSearch_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "List" ADD CONSTRAINT "List_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListMember" ADD CONSTRAINT "ListMember_listId_fkey" FOREIGN KEY ("listId") REFERENCES "List"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ListMember" ADD CONSTRAINT "ListMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Tip" ADD CONSTRAINT "Tip_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row-level security on, with no policies: Supabase's Data API reads nothing of these (docs/running/database.md)
ALTER TABLE "SavedSearch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "List" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ListMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tip" ENABLE ROW LEVEL SECURITY;
