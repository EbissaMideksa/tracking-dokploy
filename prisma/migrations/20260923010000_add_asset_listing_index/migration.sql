-- Index for the paged asset listing.
--
-- GET /api/assets orders by createdAt DESC by default and pages with
-- LIMIT/OFFSET. Without an index on createdAt, PostgreSQL must sort the whole
-- matching set on every page request — at ~1M assets that is a multi-second
-- sort per page view. A plain btree index serves both ASC and DESC ordering
-- (backward index scan), so no DESC variant is needed here.
--
-- Deliberately cheap and non-intrusive: a plain (non-concurrent) index build on
-- 1M rows takes a few seconds and briefly holds a SHARE lock, which only blocks
-- writes — the old blue/green instance keeps serving reads throughout.
--
-- The trigram indexes that make the new server-side search (ILIKE '%q%') fast
-- are intentionally NOT created here: five GIN index builds would hold that
-- SHARE lock long enough to block writes for a noticeable window. Create them
-- during a maintenance window with:
--     make asset-search-indexes
-- (scripts/enable-asset-search-indexes.sql, which uses CREATE INDEX CONCURRENTLY)

CREATE INDEX IF NOT EXISTS "Asset_createdAt_idx" ON "Asset"("createdAt");
