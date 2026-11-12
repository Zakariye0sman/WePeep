-- Demo posts marked as examples on their cards (the owner, 8 November 2026: "clearly marked as examples").
ALTER TABLE "Post" ADD COLUMN "example" BOOLEAN NOT NULL DEFAULT false;
