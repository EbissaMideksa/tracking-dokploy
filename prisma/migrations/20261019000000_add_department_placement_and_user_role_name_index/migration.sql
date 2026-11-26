-- Department placement rule + director-candidate search index.
--
-- 1. OrgUnit.placement / OrgNode.placement (DEPARTMENT rows only):
--    CORPORATE_ONLY keeps the department at the head office — the API refuses
--    Zones/Regions CATEGORY children under it — while SPREADABLE lets it
--    branch into the field arm. NULL means SPREADABLE, so every department
--    that existed before this flag keeps its current behaviour.
--    Additive and nullable: no backfill, no NOT NULL, safe on live data.
ALTER TABLE "OrgUnit" ADD COLUMN IF NOT EXISTS "placement" TEXT;
ALTER TABLE "OrgNode" ADD COLUMN IF NOT EXISTS "placement" TEXT;

-- 2. Composite index behind /api/org/director-candidates (the "Loading users…"
--    picker on the geography screens): the query filters role IN (…) and
--    ORDER BY name — previously an unindexed sort of the whole User table per
--    keystroke. IF NOT EXISTS keeps the migration idempotent against any index
--    that was already created by hand.
CREATE INDEX IF NOT EXISTS "User_role_name_idx" ON "User"("role", "name");
