-- Per-asset transaction log — the "Operational Flag" trail.
--
-- Audit already records administrative actions (assignments, permission
-- changes), but it is not asset-scoped history: it has no index that answers
-- "everything that happened to THIS asset, in order", and no room for a
-- structured payload. The asset register needs that for the operational trail —
-- every checkout, work-order milestone, parent/child change, meter reading,
-- up/down and downtime acknowledgement.
--
-- Deliberately additive and cheap: one new table, no ALTER on Asset, and
-- ON DELETE CASCADE so an asset's trail cannot outlive the asset. The three
-- indexes cover the only access patterns — the asset timeline, a type-filtered
-- timeline, and org-scoped reporting without joining through Asset.

CREATE TABLE IF NOT EXISTS "AssetEvent" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "performedById" TEXT,
    "performedByName" TEXT,
    "orgUnitPath" TEXT,

    CONSTRAINT "AssetEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AssetEvent_assetId_createdAt_idx" ON "AssetEvent"("assetId", "createdAt");
CREATE INDEX IF NOT EXISTS "AssetEvent_type_createdAt_idx" ON "AssetEvent"("type", "createdAt");
CREATE INDEX IF NOT EXISTS "AssetEvent_orgUnitPath_createdAt_idx" ON "AssetEvent"("orgUnitPath", "createdAt");

-- Cascading delete: the trail belongs to the asset.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'AssetEvent_assetId_fkey'
  ) THEN
    ALTER TABLE "AssetEvent"
      ADD CONSTRAINT "AssetEvent_assetId_fkey"
      FOREIGN KEY ("assetId") REFERENCES "Asset"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- SetNull (not cascade): the trail must survive the user being removed, so the
-- event keeps performedByName as a snapshot.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'AssetEvent_performedById_fkey'
  ) THEN
    ALTER TABLE "AssetEvent"
      ADD CONSTRAINT "AssetEvent_performedById_fkey"
      FOREIGN KEY ("performedById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
