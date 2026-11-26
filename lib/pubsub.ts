// lib/pubsub.ts
//
// Thin pub/sub wrapper around ioredis.
// - publish()   → called by API routes to broadcast events
// - subscribe() → called by the SSE route to listen for events
//
// Uses a SINGLE shared subscriber connection (redisSub) so we do not open
// one Redis connection per HTTP request.

import Redis from "ioredis"

// ── Connections ──────────────────────────────────────────────────────────────
export const redis    = new Redis(process.env.REDIS_URL!)
export const redisSub = new Redis(process.env.REDIS_URL!)

// ── In-process listener registry ─────────────────────────────────────────────
type Listener = (data: string) => void
const listeners = new Map<string, Set<Listener>>()

redisSub.psubscribe("*", (err) => {
  if (err) console.error("[pubsub] psubscribe error", err)
})

redisSub.on("pmessage", (_pattern: string, channel: string, message: string) => {
  const subs = listeners.get(channel)
  if (!subs) return
  for (const fn of subs) fn(message)
})

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Register a listener for a specific channel.
 * Returns an unsubscribe function — call it when the SSE stream closes.
 */
export function subscribe(channel: string, fn: Listener): () => void {
  if (!listeners.has(channel)) listeners.set(channel, new Set())
  listeners.get(channel)!.add(fn)

  return () => {
    listeners.get(channel)?.delete(fn)
    if (listeners.get(channel)?.size === 0) listeners.delete(channel)
  }
}

/**
 * Publish a JSON payload to a channel.
 * All SSE clients subscribed to that channel will receive the event.
 */
export async function publish(channel: string, payload: object): Promise<void> {
  await redis.publish(channel, JSON.stringify(payload))
}
