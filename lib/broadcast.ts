
// lib/broadcast.ts
import { GLOBAL_SCOPE } from "./sseScope"

type Listener = (payload: any) => void

// ── Single canonical listener registry ───────────────────────────────────────
// Used by BOTH local delivery and Redis delivery.
// Subscribing before Redis is ready still works — Redis routes here too.
const listeners = new Map<string, Set<Listener>>()

function addListener(channel: string, fn: Listener): () => void {
  if (!listeners.has(channel)) listeners.set(channel, new Set())
  listeners.get(channel)!.add(fn)
  return () => {
    listeners.get(channel)?.delete(fn)
    if (listeners.get(channel)?.size === 0) listeners.delete(channel)
  }
}

function dispatch(channel: string, payload: object): void {
  const subs = listeners.get(channel)
  if (!subs) return
  for (const fn of subs) fn(payload)
}

// ── Redis state ───────────────────────────────────────────────────────────────
let redisReady     = false
let pubClient: any = null
let subClient: any = null

async function initRedis(): Promise<void> {
  if (!process.env.REDIS_URL) {
    console.log("[broadcast] No REDIS_URL — using in-process pub/sub (dev mode)")
    return
  }
  try {
    const { default: Redis } = await import("ioredis")
    const opts = { maxRetriesPerRequest: null, enableReadyCheck: false, lazyConnect: true }

    pubClient = new Redis(process.env.REDIS_URL, opts)
    subClient = new Redis(process.env.REDIS_URL, opts)

    await Promise.all([pubClient.connect(), subClient.connect()])
    await subClient.psubscribe("bc:*")

    subClient.on("pmessage", (_pattern: string, rawChannel: string, message: string) => {
      const channel = rawChannel.slice(3) // strip "bc:" prefix
      try {
        dispatch(channel, JSON.parse(message))
      } catch {
        // ignore malformed messages
      }
    })

    redisReady = true
    console.log("[broadcast] Redis pub/sub connected ✓")
  } catch (err) {
    console.warn("[broadcast] Redis unavailable, falling back to in-process:", err)
    redisReady = false
  }
}

initRedis().catch(() => {})

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Publish to a channel.
 * Redis mode  → reaches ALL server instances + all SSE clients
 * Local mode  → reaches only listeners in this process (dev / single-server)
 */
export async function broadcast(channel: string, payload: object): Promise<void> {
  console.log(`[broadcast] →`, channel, JSON.stringify(payload).slice(0, 200))
  try {
    if (redisReady && pubClient) {
      // Redis delivers back via pmessage → dispatch()
      await pubClient.publish(`bc:${channel}`, JSON.stringify(payload))
    } else {
      // In-process: deliver directly
      dispatch(channel, payload)
    }
  } catch (err) {
    // Publishers are called fire-and-forget from request handlers. An unhandled
    // rejection here would surface as a process-level unhandledRejection, so
    // swallow it and fall back to in-process delivery.
    console.warn("[broadcast] publish failed — delivering locally:", err)
    try { dispatch(channel, payload) } catch {}
  }
}

/**
 * Subscribe to a channel.
 * Works correctly whether called before or after Redis connects.
 * @returns Unsubscribe function — MUST be called when the SSE stream closes
 */
export function subscribe(channel: string, fn: Listener): () => void {
  return addListener(channel, fn)
}

// publish is an alias so existing imports of `publish` from broadcast still work
export const publish = broadcast

// ── Org-scoped publishing ─────────────────────────────────────────────────────
// SSE subscribers filter on payload.orgPath (see lib/sseScope.ts). Publishers
// MUST attach the org path of the record they are announcing, otherwise the
// event is dropped by the scoped SSE handlers (fail-closed).

/**
 * Announce a tenant-owned record. `orgPath` is the path of the record itself
 * (asset.orgUnit.path, workOrder.orgUnit.path, …), NOT the actor's path.
 */
export function broadcastScoped(
  channel: string,
  payload: object,
  orgPath?: string | null,
): Promise<void> {
  return broadcast(channel, { ...payload, orgPath: orgPath ?? null })
}

/**
 * Announce a data-free "something changed, re-fetch" signal. Safe for every
 * subscriber because the client re-reads through the scoped REST API.
 */
export function broadcastGlobal(channel: string, payload: object): Promise<void> {
  return broadcast(channel, { ...payload, orgPath: GLOBAL_SCOPE })
}

