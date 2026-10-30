-- CreateEnum
CREATE TYPE "ReporterType" AS ENUM ('CITIZEN', 'JOURNALIST', 'OUTLET');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "reporterType" "ReporterType";
