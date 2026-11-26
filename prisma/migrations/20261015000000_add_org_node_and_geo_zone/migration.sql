-- CreateEnum: GeoCategory
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname='GeoCategory') THEN CREATE TYPE "GeoCategory" AS ENUM ('ADDIS_ABABA','REGION'); END IF; END $$;
-- CreateEnum: OrgNodeKind
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname='OrgNodeKind') THEN CREATE TYPE "OrgNodeKind" AS ENUM ('CORPORATE','DIVISION','DEPARTMENT','LOCAL_UNIT'); END IF; END $$;
-- CreateTable: GeoZone
CREATE TABLE IF NOT EXISTS "GeoZone" ("id" TEXT NOT NULL, "code" TEXT NOT NULL, "name" TEXT NOT NULL, "category" "GeoCategory" NOT NULL, "sortOrder" INTEGER NOT NULL DEFAULT 0, "directorUserId" TEXT, "directorName" TEXT, CONSTRAINT "GeoZone_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "GeoZone_code_key" ON "GeoZone"("code");
-- CreateTable: OrgNode
CREATE TABLE IF NOT EXISTS "OrgNode" ("id" TEXT NOT NULL, "kind" "OrgNodeKind" NOT NULL, "code" TEXT, "name" TEXT NOT NULL, "subtitle" TEXT, "sortOrder" INTEGER NOT NULL DEFAULT 0, "parentId" TEXT, "zoneId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "OrgNode_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX IF NOT EXISTS "OrgNode_parentId_zoneId_key" ON "OrgNode"("parentId","zoneId");
CREATE INDEX IF NOT EXISTS "OrgNode_kind_idx" ON "OrgNode"("kind");
CREATE INDEX IF NOT EXISTS "OrgNode_zoneId_idx" ON "OrgNode"("zoneId");
-- FKs
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='OrgNode_parentId_fkey') THEN ALTER TABLE "OrgNode" ADD CONSTRAINT "OrgNode_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "OrgNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='OrgNode_zoneId_fkey') THEN ALTER TABLE "OrgNode" ADD CONSTRAINT "OrgNode_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "GeoZone"("id") ON DELETE RESTRICT ON UPDATE CASCADE; END IF; END $$;
