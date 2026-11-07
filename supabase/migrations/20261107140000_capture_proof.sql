-- Proof at capture (the owner, 7 November 2026): the fingerprint (SHA-256) of a picture or video as the app's camera made
-- it, taken on the phone at that moment and sent with it, to compare with the file the site received.

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN "captureSha256" TEXT;
