
import Redis from "ioredis"

const redisOptions = {
  // Fail fast when Redis is unreachable instead of retrying forever
  // (maxRetriesPerRequest: null hangs the request and surfaces as a timeout).
  maxRetriesPerRequest: 3,
  enableReadyCheck: false,
  connectTimeout: 5000,
  retryStrategy: (times: number) => Math.min(times * 100, 3000),
}

export const redis = new Redis(
  process.env.REDIS_URL!,
  redisOptions
)

export const redisSub = new Redis(
  process.env.REDIS_URL!,
  redisOptions
)

/**
 * Org-tree cache versioning.
 *
 * /api/tree caches per scope for 30s. Without a version key, an admin who adds
 * a division would go on seeing the pre-edit tree for up to that TTL (and so
 * would everyone else), which reads as "the button did nothing".
 *
 * Instead of enumerating every scope's key to delete them (there is one per
 * org unit, and they are created lazily), the version is baked into the key.
 * Bumping it makes every existing entry a miss on the next read; the old keys
 * then age out through their own TTL.
 *
 * Failures are swallowed deliberately: a Redis blip should never fail an edit,
 * it just means the cache stays valid for its remaining seconds.
 */
export async function bumpTreeVersion(): Promise<void> {
  try { await redis.incr("tree:version") } catch {}
}

/** Current org-tree cache version. "0" when Redis is unavailable (no caching). */
export async function getTreeVersion(): Promise<string> {
  try { return (await redis.get("tree:version")) ?? "0" } catch { return "0" }
}
