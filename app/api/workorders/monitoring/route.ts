// app/api/workorders/monitoring/route.ts
//
// WorkOrder Monitoring — aggregated metrics for the monitoring dashboard.
//
// Returns KPIs, status/priority distributions, org-unit & assignee workload,
// daily throughput time-series, SLA/aging averages, and an overdue list.
//
// Auth + scope:
//   - Authenticated users only.
//   - ADMIN / SUPER_ADMIN or users holding the `wo_view_all` grant see ALL
//     work orders. Everyone else is scoped to their own org-unit subtree
//     (orgUnit.path startsWith user.orgUnit.path) — same rule as
//     GET /api/workorders.
//   - An optional `orgId` query param narrows to that org unit's subtree
//     (validated to be within the caller's scope).
//
// Live updates:
//   This endpoint is pure GET (no SSE). The UI refetches on work-order
//   events via /api/workorders/events and on a 60 s interval.

import prisma from "@/lib/prisma"
import { NextRequest, NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import { getSLAHours } from "@/lib/slaServer"
import { computeSLA } from "@/lib/sla"
import { canWoServer } from "@/lib/woPermissions.server"
import { Prisma } from "@/app/generated/prisma/client"

export const dynamic = "force-dynamic"

const OPEN_STATUSES = ["CREATED", "ASSIGNED", "CHECKED_OUT", "IN_PROGRESS"]
const DAY_MS = 86_400_000

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function monthKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

// Parse the `range` query param: "all" → 0 (all time), "Nd" → N days, else 30.
function parseRange(raw: string | null): { key: string; days: number } {
  if (!raw || raw === "all") return { key: "all", days: 0 }
  const m = /^(\d+)d$/.exec(raw)
  if (m) return { key: raw, days: Number(m[1]) }
  return { key: "30d", days: 30 }
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const url = new URL(req.url)
  const { key: rangeKey, days: rangeDays } = parseRange(url.searchParams.get("range"))
  const orgIdParam = url.searchParams.get("orgId") || undefined

  const viewAll =
    ["ADMIN", "SUPER_ADMIN"].includes(user.role) ||
    (await canWoServer(user.role, "wo_view_all"))

  // ── Build scope filter ───────────────────────────────────────────────────
  // viewAll callers see everything; others are scoped to their org subtree.
  // An optional `orgId` narrows further (validated to be within scope).
  let scopePath: string | null = null
  if (!viewAll) scopePath = user.orgUnit.path

  if (orgIdParam) {
    const org = await prisma.orgUnit.findUnique({
      where: { id: orgIdParam },
      select: { path: true },
    })
    if (org) {
      if (!viewAll && !org.path.startsWith(user.orgUnit.path)) {
        return NextResponse.json({ error: "Out of scope" }, { status: 403 })
      }
      scopePath = org.path
    }
  }

  const scopeWhere: Prisma.WorkOrderWhereInput = scopePath
    ? { orgUnit: { path: { startsWith: scopePath } } }
    : {}

  // ── Single scoped fetch: scalar fields + small relations ─────────────────
  const orders = await prisma.workOrder.findMany({
    where: scopeWhere,
    select: {
      id: true,
      workOrderNo: true,
      title: true,
      status: true,
      priority: true,
      orgUnitId: true,
      assignedToId: true,
      createdAt: true,
      scheduledAt: true,
      startedAt: true,
      completedAt: true,
      archivedAt: true,
      orgUnit: { select: { id: true, name: true, path: true } },
      assignedTo: { select: { id: true, name: true } },
    },
  })

  const now = Date.now()
  const rangeStart = rangeDays > 0 ? now - rangeDays * DAY_MS : 0

  // ── Totals ───────────────────────────────────────────────────────────────
  const total = orders.length
  let open = 0,
    inProgress = 0,
    completed = 0,
    archived = 0,
    overdue = 0
  for (const o of orders) {
    if (OPEN_STATUSES.includes(o.status)) open++
    if (o.status === "IN_PROGRESS") inProgress++
    if (o.status === "COMPLETED") completed++
    if (o.status === "ARCHIVED") archived++
    if (
      o.scheduledAt &&
      new Date(o.scheduledAt).getTime() < now &&
      OPEN_STATUSES.includes(o.status)
    )
      overdue++
  }
  const closed = completed + archived
  const completionRate = total ? Math.round((closed / total) * 100) : 0

  // ── Distribution: status ─────────────────────────────────────────────────
  const statusMap = new Map<string, number>()
  for (const o of orders) statusMap.set(o.status, (statusMap.get(o.status) || 0) + 1)
  const byStatus = [...statusMap.entries()]
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count)

  // ── Distribution: priority ───────────────────────────────────────────────
  const priorityMap = new Map<string, number>()
  for (const o of orders)
    if (o.priority) priorityMap.set(o.priority, (priorityMap.get(o.priority) || 0) + 1)
  const byPriority = [...priorityMap.entries()]
    .map(([priority, count]) => ({ priority, count }))
    .sort((a, b) => b.count - a.count)

  // ── Org-unit workload (open vs total), top 10 by total ───────────────────
  const orgMap = new Map<string, { name: string; open: number; total: number }>()
  for (const o of orders) {
    const name = o.orgUnit?.name || o.orgUnitId.slice(0, 8)
    const e = orgMap.get(o.orgUnitId) || { name, open: 0, total: 0 }
    e.total++
    if (OPEN_STATUSES.includes(o.status)) e.open++
    orgMap.set(o.orgUnitId, e)
  }
  const byOrgUnit = [...orgMap.entries()]
    .map(([orgUnitId, v]) => ({ orgUnitId, ...v }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 10)

  // ── Assignee workload (open vs total), top 10 by open ────────────────────
  const assigneeMap = new Map<string, { name: string; open: number; total: number }>()
  let unassignedOpen = 0
  for (const o of orders) {
    if (!o.assignedToId) {
      if (OPEN_STATUSES.includes(o.status)) unassignedOpen++
      continue
    }
    const name = o.assignedTo?.name || o.assignedToId.slice(0, 8)
    const e = assigneeMap.get(o.assignedToId) || { name, open: 0, total: 0 }
    e.total++
    if (OPEN_STATUSES.includes(o.status)) e.open++
    assigneeMap.set(o.assignedToId, e)
  }
  const assigneeWorkload = [...assigneeMap.entries()]
    .map(([assigneeId, v]) => ({ assigneeId, ...v }))
    .sort((a, b) => b.open - a.open)
    .slice(0, 10)

  // ── Throughput time-series (created vs completed) ────────────────────────
  // rangeDays > 0 → daily buckets for the window; "all" → monthly buckets.
  let timeseries: { date: string; created: number; completed: number }[]
  if (rangeDays > 0) {
    const buckets = new Map<string, { date: string; created: number; completed: number }>()
    for (let i = rangeDays - 1; i >= 0; i--) {
      const key = dayKey(new Date(now - i * DAY_MS))
      buckets.set(key, { date: key, created: 0, completed: 0 })
    }
    for (const o of orders) {
      const ck = dayKey(new Date(o.createdAt))
      const cb = buckets.get(ck)
      if (cb) cb.created++
      if (o.completedAt) {
        const dk = dayKey(new Date(o.completedAt))
        const db = buckets.get(dk)
        if (db) db.completed++
      }
    }
    timeseries = [...buckets.values()]
  } else {
    const buckets = new Map<string, { date: string; created: number; completed: number }>()
    for (const o of orders) {
      const ck = monthKeyOf(new Date(o.createdAt))
      const cb = buckets.get(ck) || { date: ck, created: 0, completed: 0 }
      cb.created++
      buckets.set(ck, cb)
      if (o.completedAt) {
        const dk = monthKeyOf(new Date(o.completedAt))
        const db = buckets.get(dk) || { date: dk, created: 0, completed: 0 }
        db.completed++
        buckets.set(dk, db)
      }
    }
    timeseries = [...buckets.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-24)
  }

  // ── Throughput summary ───────────────────────────────────────────────────
  const createdInRange = orders.filter(
    (o) => new Date(o.createdAt).getTime() >= rangeStart
  ).length
  const completedInRange = orders.filter(
    (o) => o.completedAt && new Date(o.completedAt).getTime() >= rangeStart
  ).length
  const completionDurations = orders
    .filter((o) => o.completedAt)
    .map((o) => new Date(o.completedAt!).getTime() - new Date(o.createdAt).getTime())
    .filter((d) => d >= 0)
  const avgCompletionMs = completionDurations.length
    ? completionDurations.reduce((a, b) => a + b, 0) / completionDurations.length
    : 0
  const avgCompletionHours = Math.round((avgCompletionMs / 3_600_000) * 10) / 10

  // ── Aging: average age per open status ───────────────────────────────────
  const agingMap = new Map<string, { sum: number; count: number }>()
  for (const o of orders) {
    if (!OPEN_STATUSES.includes(o.status)) continue
    const age = now - new Date(o.createdAt).getTime()
    const e = agingMap.get(o.status) || { sum: 0, count: 0 }
    e.sum += age
    e.count++
    agingMap.set(o.status, e)
  }
  const aging = {
    avgOpenAgeMs: open
      ? Math.round(
          [...agingMap.values()].reduce((a, e) => a + e.sum, 0) / open
        )
      : 0,
    byStatus: [...agingMap.entries()].map(([status, e]) => ({
      status,
      count: e.count,
      avgMs: e.count ? Math.round(e.sum / e.count) : 0,
    })),
  }

  // ── Overdue detail (top 50, with relations) ──────────────────────────────
  const overdueRows = await prisma.workOrder.findMany({
    where: {
      ...scopeWhere,
      scheduledAt: { lt: new Date(now) },
      status: { in: OPEN_STATUSES },
    },
    include: {
      orgUnit: { select: { id: true, name: true, path: true } },
      asset: { select: { tagNumber: true, serialNumber: true } },
      assignedTo: { select: { id: true, name: true } },
    },
    orderBy: { scheduledAt: "asc" },
    take: 50,
  })
  const overdueDetail = overdueRows.map((o) => ({
    id: o.id,
    workOrderNo: o.workOrderNo,
    title: o.title,
    status: o.status,
    priority: o.priority,
    scheduledAt: o.scheduledAt,
    orgUnit: o.orgUnit?.name || null,
    assetTag: o.asset?.tagNumber || null,
    assignee: o.assignedTo?.name || null,
    ageMs: now - new Date(o.createdAt).getTime(),
  }))

  // ── SLA tracking ─────────────────────────────────────────────────────────
  const slaHours = await getSLAHours()
  let slaOnTrack = 0, slaWarning = 0, slaBreached = 0
  for (const o of orders) {
    if (!OPEN_STATUSES.includes(o.status)) continue
    const sla = computeSLA(o.createdAt, o.status, o.completedAt, slaHours)
    if (sla.status === "on_track") slaOnTrack++
    else if (sla.status === "warning") slaWarning++
    else if (sla.status === "breached") slaBreached++
  }

  return NextResponse.json(
    {
      generatedAt: new Date().toISOString(),
      scope: viewAll ? "all" : "own",
      range: rangeKey,
      rangeDays,
      totals: {
        total,
        open,
        inProgress,
        completed,
        archived,
        closed,
        overdue,
        completionRate,
        unassignedOpen,
        sla: { onTrack: slaOnTrack, warning: slaWarning, breached: slaBreached, warningHours: slaHours },
      },
      throughput: {
        createdInRange,
        completedInRange,
        avgCompletionHours,
      },
      byStatus,
      byPriority,
      byOrgUnit,
      assigneeWorkload,
      timeseries,
      aging,
      overdue: { count: overdue, items: overdueDetail },
    },
    { headers: { "Cache-Control": "no-store" } }
  )
}
