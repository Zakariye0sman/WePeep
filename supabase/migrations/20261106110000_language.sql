-- The language the app is shown in (the owner, 5 November 2026: "the app's text in other languages"), when someone
-- signed in chose one; otherwise it follows their phone's (lib/site/i18n.ts). Kept with the account, not in a cookie.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "language" TEXT;
