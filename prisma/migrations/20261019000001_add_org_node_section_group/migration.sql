-- Add SECTION and GROUP to the OrgNodeKind enum (OrgNode tree).
--
-- These tiers represent the local workforce hierarchy under departments:
--   • SECTION — corporate-arm grouping (e.g. "FN O&M HQ", "FN O&M Support")
--   • GROUP   — team under a section (e.g. "HQ Group-1", "Support Group-2")
--
-- Additive only — existing rows are unaffected. NULLs in Postgres never
-- collide, so the @@unique([parentId, zoneId]) index is safe.
ALTER TYPE "OrgNodeKind" ADD VALUE IF NOT EXISTS 'SECTION';
ALTER TYPE "OrgNodeKind" ADD VALUE IF NOT EXISTS 'GROUP';