-- Which way the camera faced as a file was recorded, by the phone's compass (the owner, 13 November 2026: an event's map
-- shows each report's direction as a cone). A bearing only, in degrees from north; never a position.
ALTER TABLE "MediaAsset" ADD COLUMN "captureHeading" INTEGER;
