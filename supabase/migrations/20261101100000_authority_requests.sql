-- CreateTable
CREATE TABLE "AuthorityRequest" (
    "id" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "outcome" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthorityRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuthorityRequest_receivedAt_idx" ON "AuthorityRequest"("receivedAt");

ALTER TABLE "AuthorityRequest" ENABLE ROW LEVEL SECURITY;
