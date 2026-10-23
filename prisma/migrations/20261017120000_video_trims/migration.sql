-- A trimmed video: how long the recording was, so that its post can say how much of it is shown (lib/media/video-edits.ts).

-- AlterTable
ALTER TABLE "MediaAsset" ADD COLUMN "trimmedFrom" REAL;
