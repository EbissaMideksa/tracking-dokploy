import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import prisma from "@/lib/prisma"
import { unlink } from "fs/promises"
import path from "path"

export const dynamic = "force-dynamic"

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await ctx.params
  const file = await prisma.storedFile.findUnique({ where: { id } })
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 })

  // Allow uploader, admin, or super admin
  const canDelete = file.uploadedById === user.id || ["ADMIN", "SUPER_ADMIN"].includes(user.role)
  if (!canDelete) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  await prisma.storedFile.delete({ where: { id } })
  if (file.path.startsWith("/uploads/")) {
    const abs = path.join(process.cwd(), "public", file.path)
    await unlink(abs).catch(() => {})
  }

  return NextResponse.json({ ok: true })
}
