-- GROUP tier under a section in the corporate arm (see lib/orgStructure.ts).
--
-- The production database already carries this value — it was added by a local
-- `prisma db push` during the org-structure rework, and the seed has written
-- GROUP nodes — so this migration is a no-op there (IF NOT EXISTS) and simply
-- brings the migration history back in sync with the schema.
--
-- ADD VALUE is safe here: the new value is never used inside this same
-- statement, and the stack runs postgres:16-alpine, which allows
-- ALTER TYPE ... ADD VALUE in a transaction.

ALTER TYPE "OrgType" ADD VALUE IF NOT EXISTS 'GROUP';
