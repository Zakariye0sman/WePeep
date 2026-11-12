-- Safety on the map, step 1 (docs/plans/map.md; the owner's spec, 8 November 2026): an exact position is shown only to
-- about 500 metres near a shelter, a clinic or a social facility, or where a reporter keeps posting from, and until it
-- has been checked (src/lib/places/protect.ts).

-- AlterTable
ALTER TABLE "Post" ADD COLUMN "spotCheckedAt" TIMESTAMP(3),
ADD COLUMN "spotWidened" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ProtectedArea" (
    "key" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProtectedArea_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ProtectedPlace" (
    "areaKey" TEXT NOT NULL,
    "osmId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "ProtectedPlace_pkey" PRIMARY KEY ("areaKey","osmId")
);

-- AddForeignKey
ALTER TABLE "ProtectedPlace" ADD CONSTRAINT "ProtectedPlace_areaKey_fkey" FOREIGN KEY ("areaKey") REFERENCES "ProtectedArea"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- (closed to Supabase's Data API, as every other table is: the baseline says why)
ALTER TABLE "ProtectedArea" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ProtectedPlace" ENABLE ROW LEVEL SECURITY;
