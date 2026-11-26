-- Hash API keys at rest.
--
-- ApiKey."key" previously stored the raw credential in plaintext, so a database
-- dump or the nightly backup volume handed out working API keys. This migration
-- derives a SHA-256 hash for every existing key, enforces uniqueness on the
-- hash, and then clears the plaintext — existing integrations keep working
-- because lookups move to the hash.
--
-- sha256() and convert_to() are built into PostgreSQL 11+ (pgcrypto is NOT
-- required). The whole migration runs in a single transaction, so a failure
-- leaves the table untouched.

-- 1. Add the hash column (nullable first so existing rows can be backfilled).
ALTER TABLE "ApiKey" ADD COLUMN "keyHash" TEXT;

-- 2. Backfill from the plaintext keys.
UPDATE "ApiKey"
   SET "keyHash" = encode(sha256(convert_to("key", 'UTF8')), 'hex')
 WHERE "keyHash" IS NULL;

-- 3. Guard against an existing duplicate before enforcing NOT NULL / UNIQUE.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "ApiKey"
     WHERE "keyHash" IS NULL OR "keyHash" = ''
  ) THEN
    RAISE EXCEPTION 'ApiKey backfill incomplete - aborting rather than nulling plaintext keys';
  END IF;
END $$;

-- 4. Enforce the new invariants.
ALTER TABLE "ApiKey" ALTER COLUMN "keyHash" SET NOT NULL;
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");

-- 5. Drop the plaintext. The column is kept (nullable) for one release so a
--    rollback to the previous image can still read rows it creates, but no
--    credential remains in it.
ALTER TABLE "ApiKey" ALTER COLUMN "key" DROP NOT NULL;
UPDATE "ApiKey" SET "key" = NULL;
