-- User.geoZoneId — the operational zone/region a NON-corporate (field) worker
-- is populated under. orgUnitId stays the worker's FUNCTIONAL unit
-- (department/section/group); this separate attribute is what places them in
-- the zone/region operational director's office. Null for corporate workers
-- (who never appear in an operational office).

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "geoZoneId" TEXT;

-- AddForeignKey — Prisma's default action for an optional relation. Guarded so
-- a database that already got the column via `db push` does not fail here.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'User_geoZoneId_fkey'
  ) THEN
    ALTER TABLE "User"
      ADD CONSTRAINT "User_geoZoneId_fkey"
      FOREIGN KEY ("geoZoneId") REFERENCES "GeoZone"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "User_geoZoneId_idx" ON "User"("geoZoneId");