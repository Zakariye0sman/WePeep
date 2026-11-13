-- The community guidelines (the owner, 12 November 2026: "clear rules against naming or hunting suspects and posting
-- private people's details"): naming or hunting a suspect is a fifth reason a post can be taken down
-- (src/lib/moderation/removal-reasons.ts, src/components/help/rules.tsx).

-- AlterEnum
ALTER TYPE "RemovalReason" ADD VALUE 'NAMING_SUSPECTS' AFTER 'CREDIBLE_THREAT';
ALTER TYPE "FlagKind" ADD VALUE 'NAMING_SUSPECTS' AFTER 'CREDIBLE_THREAT';
