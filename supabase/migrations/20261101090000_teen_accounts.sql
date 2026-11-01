-- AlterTable
ALTER TABLE "User" ADD COLUMN     "awaitingParent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "birthMonth" INTEGER,
ADD COLUMN     "birthYear" INTEGER,
ADD COLUMN     "teen" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Supervision" (
    "teenId" TEXT NOT NULL,
    "parentId" TEXT,
    "code" TEXT,
    "codeAt" TIMESTAMP(3),
    "consentedAt" TIMESTAMP(3),
    "dailyMinutes" INTEGER,
    "weeklyMinutes" INTEGER,
    "allowedFrom" INTEGER,
    "allowedTo" INTEGER,
    "zone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Supervision_pkey" PRIMARY KEY ("teenId")
);

-- CreateTable
CREATE TABLE "TeenTime" (
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeenTime_pkey" PRIMARY KEY ("userId","day")
);

-- CreateIndex
CREATE UNIQUE INDEX "Supervision_code_key" ON "Supervision"("code");

-- CreateIndex
CREATE INDEX "Supervision_parentId_idx" ON "Supervision"("parentId");

-- AddForeignKey
ALTER TABLE "Supervision" ADD CONSTRAINT "Supervision_teenId_fkey" FOREIGN KEY ("teenId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Supervision" ADD CONSTRAINT "Supervision_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeenTime" ADD CONSTRAINT "TeenTime_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Supervision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TeenTime" ENABLE ROW LEVEL SECURITY;
