-- Fewer kinds of reaction (the owner, 5 November 2026, from the review of what the app had twice over: "Keep 'I saw
-- this too' ... a like, and one emoji set"): thanking the reporter and marking a comment helpful are gone. Their votes
-- and the notifications they made are deleted; the kinds stay in their enums (taking a value out of a Postgres enum
-- means remaking the type), never used now.

DELETE FROM "Vote" WHERE "kind" IN ('THANK', 'HELPFUL_COMMENT');
DELETE FROM "Notification" WHERE "kind" IN ('THANKED', 'COMMENT_HELPFUL');
