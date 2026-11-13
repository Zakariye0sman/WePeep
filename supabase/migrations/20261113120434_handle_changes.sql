-- AlterTable
ALTER TABLE "User" ADD COLUMN     "handleChangedAt" TIMESTAMP(3),
ADD COLUMN     "handleChanges" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "HandleChange" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "oldName" TEXT NOT NULL,
    "newName" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HandleChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HandleChange_oldName_changedAt_idx" ON "HandleChange"("oldName", "changedAt");

-- CreateIndex
CREATE INDEX "HandleChange_userId_changedAt_idx" ON "HandleChange"("userId", "changedAt");

-- AddForeignKey
ALTER TABLE "HandleChange" ADD CONSTRAINT "HandleChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HandleChange" ENABLE ROW LEVEL SECURITY;
