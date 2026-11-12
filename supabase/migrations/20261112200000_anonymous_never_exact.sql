-- An anonymous post is never exact (CLAUDE.md, "Safety on the map"; docs/plans/map.md step 1): an exact spot can name
-- who was there. From now on none is kept for one (src/lib/posts/create.ts); any kept before that goes.
UPDATE "Post"
SET "preciseLocationOptIn" = false, "preciseLatitude" = NULL, "preciseLongitude" = NULL, "preciseLabel" = NULL
WHERE "anonymous" = true
  AND ("preciseLocationOptIn" = true OR "preciseLatitude" IS NOT NULL OR "preciseLongitude" IS NOT NULL OR "preciseLabel" IS NOT NULL);
