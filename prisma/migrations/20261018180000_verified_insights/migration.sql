-- Verified accounts (lib/accounts/verified.ts): what Prosophic confirmed an account to be, and when; and how many times a post
-- was seen in a feed (lib/posts/insights.ts). Added in place, rather than by building the tables again.
ALTER TABLE "User" ADD COLUMN "verifiedAs" TEXT;
ALTER TABLE "User" ADD COLUMN "verifiedAt" DATETIME;
ALTER TABLE "Post" ADD COLUMN "seen" INTEGER NOT NULL DEFAULT 0;
