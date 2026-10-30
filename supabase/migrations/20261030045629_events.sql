-- CreateEnum
CREATE TYPE "IncidentNoteKind" AS ENUM ('KNOWN', 'UNKNOWN', 'BACKGROUND');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationKind" ADD VALUE 'EVENT_UPDATE';
ALTER TYPE "NotificationKind" ADD VALUE 'QUESTION_ANSWERED';
ALTER TYPE "NotificationKind" ADD VALUE 'MARKED_SAFE';
ALTER TYPE "NotificationKind" ADD VALUE 'COVERAGE_REQUEST';
ALTER TYPE "NotificationKind" ADD VALUE 'COVERAGE_CLAIMED';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "incidentId" TEXT;

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "incidentId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "coverageAlerts" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nearbyRadiusKm" INTEGER,
ADD COLUMN     "officialAs" TEXT;

-- CreateTable
CREATE TABLE "Incident" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "locationId" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "serious" BOOLEAN NOT NULL DEFAULT false,
    "startedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mergedIntoId" TEXT,

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentNote" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "kind" "IncidentNoteKind" NOT NULL,
    "text" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "IncidentNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentFollow" (
    "userId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IncidentFollow_pkey" PRIMARY KEY ("userId","incidentId")
);

-- CreateTable
CREATE TABLE "IncidentQuestion" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "askerId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "IncidentQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentAnswer" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "IncidentAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafeCheck" (
    "userId" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SafeCheck_pkey" PRIMARY KEY ("userId","incidentId")
);

-- CreateTable
CREATE TABLE "CoverageRequest" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "CoverageRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoverageClaim" (
    "requestId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoverageClaim_pkey" PRIMARY KEY ("requestId","userId")
);

-- CreateIndex
CREATE INDEX "Incident_updatedAt_idx" ON "Incident"("updatedAt");

-- CreateIndex
CREATE INDEX "IncidentNote_incidentId_kind_idx" ON "IncidentNote"("incidentId", "kind");

-- CreateIndex
CREATE INDEX "IncidentFollow_incidentId_idx" ON "IncidentFollow"("incidentId");

-- CreateIndex
CREATE INDEX "IncidentQuestion_incidentId_createdAt_idx" ON "IncidentQuestion"("incidentId", "createdAt");

-- CreateIndex
CREATE INDEX "IncidentAnswer_questionId_idx" ON "IncidentAnswer"("questionId");

-- CreateIndex
CREATE INDEX "SafeCheck_incidentId_idx" ON "SafeCheck"("incidentId");

-- CreateIndex
CREATE INDEX "CoverageRequest_closedAt_createdAt_idx" ON "CoverageRequest"("closedAt", "createdAt");

-- CreateIndex
CREATE INDEX "Post_incidentId_createdAt_idx" ON "Post"("incidentId", "createdAt");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "Incident"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentNote" ADD CONSTRAINT "IncidentNote_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentNote" ADD CONSTRAINT "IncidentNote_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentNote" ADD CONSTRAINT "IncidentNote_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentFollow" ADD CONSTRAINT "IncidentFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentFollow" ADD CONSTRAINT "IncidentFollow_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentQuestion" ADD CONSTRAINT "IncidentQuestion_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentQuestion" ADD CONSTRAINT "IncidentQuestion_askerId_fkey" FOREIGN KEY ("askerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentAnswer" ADD CONSTRAINT "IncidentAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "IncidentQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentAnswer" ADD CONSTRAINT "IncidentAnswer_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafeCheck" ADD CONSTRAINT "SafeCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafeCheck" ADD CONSTRAINT "SafeCheck_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoverageRequest" ADD CONSTRAINT "CoverageRequest_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoverageRequest" ADD CONSTRAINT "CoverageRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoverageClaim" ADD CONSTRAINT "CoverageClaim_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "CoverageRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoverageClaim" ADD CONSTRAINT "CoverageClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Incident" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IncidentNote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IncidentFollow" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IncidentQuestion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IncidentAnswer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SafeCheck" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoverageRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CoverageClaim" ENABLE ROW LEVEL SECURITY;
