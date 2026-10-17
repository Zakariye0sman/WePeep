-- Threads (lib/posts/threads.ts): how many posts its author added to each post as a thread, still up. Added in place
-- (SQLite gives the rows already there the default), rather than by building the table again.
ALTER TABLE "Post" ADD COLUMN "threadParts" INTEGER NOT NULL DEFAULT 0;

-- Counted once for what is already there: the replies by a post's author to it, and to those, and so on.
WITH RECURSIVE "part"("id", "rootId") AS (
  SELECT "reply"."id", "reply"."rootId"
    FROM "Post" AS "reply" JOIN "Post" AS "root" ON "root"."id" = "reply"."rootId"
    WHERE "reply"."parentId" = "reply"."rootId" AND "reply"."authorId" = "root"."authorId"
  UNION
  SELECT "reply"."id", "reply"."rootId"
    FROM "Post" AS "reply" JOIN "part" ON "reply"."parentId" = "part"."id" JOIN "Post" AS "root" ON "root"."id" = "reply"."rootId"
    WHERE "reply"."authorId" = "root"."authorId"
)
UPDATE "Post" SET "threadParts" = (
  SELECT count(*) FROM "part" JOIN "Post" AS "one" ON "one"."id" = "part"."id"
    WHERE "part"."rootId" = "Post"."id" AND "one"."removedAt" IS NULL
)
WHERE "parentId" IS NULL;
