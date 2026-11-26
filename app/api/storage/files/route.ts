import { NextResponse } from "next/server"
import { getCurrentUser } from "@/lib/auth"
import prisma from "@/lib/prisma"
import { writeFile, mkdir } from "fs/promises"
import path from "path"
import { randomUUID } from "crypto"

export const dynamic = "force-dynamic"

export async function GET(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const q = (searchParams.get("q") || "").trim()
  const category = (searchParams.get("category") || "").trim()

  const where: any = {}
  if (category) where.category = category
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { originalName: { contains: q, mode: "insensitive" } },
      { notes: { contains: q, mode: "insensitive" } },
    ]
  }

  const files = await prisma.storedFile.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: { uploadedBy: { select: { id: true, name: true, email: true } } },
    take: 200,
  })

  return NextResponse.json({ files })
}

export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const form = await req.formData()
  const file = form.get("file")
  const category = String(form.get("category") || "general")
  const notes = String(form.get("notes") || "")

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "File required" }, { status: 400 })
  }
  if (file.size > 20 * 1024 * 1024) {
    return NextResponse.json({ error: "File too large (max 20MB)" }, { status: 400 })
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_")
  const ext = path.extname(safeName)
  const storedName = `${Date.now()}-${randomUUID().slice(0, 8)}${ext}`
  const relDir = `/uploads/storage`
  const absDir = path.join(process.cwd(), "public", "uploads", "storage")
  await mkdir(absDir, { recursive: true })
  const buffer = Buffer.from(await file.arrayBuffer())
  await writeFile(path.join(absDir, storedName), buffer)

  const relPath = `${relDir}/${storedName}`
  const record = await prisma.storedFile.create({
    data: {
      name: safeName,
      originalName: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      path: relPath,
      url: relPath,
      category,
      notes: notes || null,
      uploadedById: user.id,
    },
    include: { uploadedBy: { select: { id: true, name: true, email: true } } },
  })

  return NextResponse.json({ file: record }, { status: 201 })
}
