-- Directory / oversight columns for the Users page.
--
-- 1. employeeId (the "Oracle ID"), jobTitle — HR attributes an admin
--    cross-references when scoping people to org units.
-- 2. status — account state, enforced at sign-in (anything but ACTIVE is
--    refused by app/api/auth/login/route.ts). Defaulted to ACTIVE so every
--    existing account keeps working.
-- 3. lastLoginAt — written on every successful authentication.
-- 4. managerId — "Reports To", the approval chain for work orders and asset
--    transfers. Self-referencing FK on the same table.
--
-- Every statement is ADD COLUMN IF NOT EXISTS (or constraint-guarded) so a
-- database that already received these columns through `db push` does not
-- fail here, matching the house style of 20261007000001.

-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "employeeId" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "jobTitle" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "managerId" TEXT;

-- AddForeignKey — optional self-relation, guarded the same way as the
-- departmentId FK in 20261007000001.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'User_managerId_fkey'
  ) THEN
    ALTER TABLE "User"
      ADD CONSTRAINT "User_managerId_fkey"
      FOREIGN KEY ("managerId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "User_managerId_idx" ON "User"("managerId");
-- The Users page filters on status, so keep the filter off a sequential scan.
CREATE INDEX IF NOT EXISTS "User_status_idx" ON "User"("status");
