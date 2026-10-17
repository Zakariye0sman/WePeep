-- Folders for saved posts (lib/saves.ts): the folder a saved post is kept in, by its name.

-- AlterTable
ALTER TABLE "Save" ADD COLUMN "folder" TEXT;

