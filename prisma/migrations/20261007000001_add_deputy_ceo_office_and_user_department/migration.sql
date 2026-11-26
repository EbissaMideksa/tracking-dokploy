-- Matrix organization, in two parts:
--
-- 1. DEPUTY_CEO_OFFICE — a country-level staff office that owns the FIELD arm.
--    Zones/regions (with their areas, sites and one operational director each)
--    hang off it instead of being repeated under every department, so an
--    operational director is accountable to the deputy CEO office and each
--    zone/region exists exactly once.
--
-- 2. User.departmentId — the second affiliation. A field worker SITS on an
--    area/site (orgUnitId, inside the deputy-CEO branch) and BELONGS to a
--    department (departmentId), so the department hierarchy keeps its people
--    without nesting them under it. Null for everyone in the corporate
--    hierarchy itself and for the operational directors.
--
-- ADD VALUE is safe here: the new value is never used inside this same
-- statement, and the stack runs postgres:16-alpine, which allows
-- ALTER TYPE ... ADD VALUE in a transaction.

ALTER TYPE "OrgType" ADD VALUE IF NOT EXISTS 'DEPUTY_CEO_OFFICE';

-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "departmentId" TEXT;

-- AddForeignKey — Prisma's default action for an optional relation. Guarded so
-- a database that already got the column via `db push` does not fail here.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'User_departmentId_fkey'
  ) THEN
    ALTER TABLE "User"
      ADD CONSTRAINT "User_departmentId_fkey"
      FOREIGN KEY ("departmentId") REFERENCES "OrgUnit"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_departmentId_idx" ON "User"("departmentId");
