-- Automatic captions on a video posted publicly (the owner, 7 November 2026, as TikTok and Instagram make them): made for
-- its speech by the AI after it is posted, kept beside the reporter's own words.

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN "autoWords" JSONB;
