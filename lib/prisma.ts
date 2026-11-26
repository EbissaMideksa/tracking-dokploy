
import { Pool } from "pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = global as unknown as {
  pgPool: Pool;
  prisma: PrismaClient;
};

// ── pg.Pool singleton ──────────────────────────────────────────────────────
// Pool MUST live on globalThis — if this module is re-evaluated, the old pool
// is reused instead of creating a new one with fresh (cold) connections.
//
// idleTimeoutMillis: pg default is only 10 000 ms (10 s). After 10 s idle,
// ALL connections are destroyed. The next page navigation then pays the full
// TCP + TLS + Postgres auth reconnect cost on every query — that's your 22 s.
const pgPool =
  globalForPrisma.pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 600_000,      // 10 min — keep connections alive between navigations
    connectionTimeoutMillis: 30_000, // 30s — Neon free-tier cold starts can exceed the old 10s cap
  });

// ── PrismaClient singleton ─────────────────────────────────────────────────
const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg(pgPool),
    log: [
      { emit: "stdout", level: "warn" },
      { emit: "stdout", level: "error" },
    ],
  });

// ── Always assign to globalThis, not just in dev ───────────────────────────
// Original code had `if (NODE_ENV !== 'production')` here, which meant the
// global was never populated in production — defeating the singleton entirely.
globalForPrisma.pgPool = pgPool;
globalForPrisma.prisma = prisma;

export default prisma;
