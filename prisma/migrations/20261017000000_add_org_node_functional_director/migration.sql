-- OrgNode gains a functional director (one per DEPARTMENT). Additive only —
-- mirrors GeoZone.directorUserId / directorName, which the 20261015 migration
-- created for the shared OPERATIONAL director of a geography.
ALTER TABLE "OrgNode" ADD COLUMN IF NOT EXISTS "directorUserId" TEXT;
ALTER TABLE "OrgNode" ADD COLUMN IF NOT EXISTS "directorName" TEXT;
