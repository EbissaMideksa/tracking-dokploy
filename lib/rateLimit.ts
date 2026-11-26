// lib/rateLimit.ts
// ─────────────────────────────────────────────────────────────────────────────
// Redis-backed fixed-window rate limiter.
//
// The previous implementation kept counters in a module-level Map, which is
// wrong for this deployment:
//   • blue/green runs TWO app containers (app-blue + app-green), so each kept
//     its own counter and the effective limit was 2x the configured value;
//   • every deploy/restart reset every counter, so an attacker only had to wait
//     for a rollover to get a clean slate.
// Redis is already a hard dependency here (pub/sub + the user cache), so the
// counter now lives there and is shared by all instances.
//
// If Redis is unreachable we degrade to the old in-process behaviour rather
// than locking every user out of the login page.
// ─────────────────────────────────────────────────────────────────────────────

import { redis } from "./redis"

const fallback = new Map<string, { count: number; resetAt: number }>()

function fallbackLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const entry = fallback.get(key)

  if (!entry || now > entry.resetAt) {
    fallback.set(key, { count: 1, resetAt: now + windowMs })
    return true // allowed
  }

  if (entry.count >= limit) return false // blocked

  entry.count++
  return true
}

// Purge stale fallback entries so the map can't grow unbounded. unref() keeps
// this timer from holding the event loop open in one-shot processes.
const purge = setInterval(() => {
  const now = Date.now()
  for (const [key, val] of fallback.entries()) {
    if (now > val.resetAt) fallback.delete(key)
  }
}, 5 * 60 * 1000) as unknown as { unref?: () => void }
purge.unref?.()

/**
 * @returns true if the request is ALLOWED, false if it should be rejected.
 */
export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<boolean> {
  try {
    const redisKey = `rl:${key}`
    const count = await redis.incr(redisKey)
    // Set the expiry only on the first hit so the window is fixed, not sliding.
    if (count === 1) await redis.pexpire(redisKey, windowMs)
    return count <= limit
  } catch (err) {
    console.warn("[rateLimit] Redis unavailable — using in-process fallback:", err)
    return fallbackLimit(key, limit, windowMs)
  }
}

/**
 * Clears a window early. Call this after a SUCCESSFUL login so a user who
 * mistyped their password a few times isn't throttled for the rest of the
 * window.
 */
export async function rateLimitReset(key: string): Promise<void> {
  try {
    await redis.del(`rl:${key}`)
  } catch {}
  fallback.delete(key)
}

