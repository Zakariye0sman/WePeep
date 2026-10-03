-- AlterTable
ALTER TABLE "User" ADD COLUMN "onboardedAt" DATETIME;

-- Everyone who had already chosen a username joined before these steps existed: they are not sent through them.
UPDATE "User" SET "onboardedAt" = COALESCE("termsAcceptedAt", "createdAt") WHERE "username" IS NOT NULL;
