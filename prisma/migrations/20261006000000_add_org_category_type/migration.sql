-- New GROUPING tier between DEPARTMENT and the field units.
--
-- Before this, a department's children were the zones/regions themselves, so
-- "Zones"/"Regions"/"Corporate" had nowhere to live. They are now real
-- nodes (type CATEGORY) and the zones hang off "Zones", the regions off
-- "Regions". See lib/orgStructure.ts for the enforced parent→child rules and
-- scripts/restructure-org-hierarchy.ts to retrofit an already-seeded tree.
--
-- ADD VALUE (rather than the create-new-type dance) is safe here: the new
-- value is never used inside this same statement, and the stack runs
-- postgres:16-alpine, which allows ALTER TYPE ... ADD VALUE in a transaction.

ALTER TYPE "OrgType" ADD VALUE IF NOT EXISTS 'CATEGORY';
