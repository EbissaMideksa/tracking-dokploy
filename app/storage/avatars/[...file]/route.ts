import { NextResponse } from "next/server"
import { streamPhoto } from "@/lib/storage"

// Serves avatar objects from a PRIVATE S3-compatible bucket (Filebase free tier)
// to the browser, using server-side credentials. The DB stores relative paths
// like "/storage/avatars/<file>"; this route returns the matching S3 object.
export async function GET(
  _req: Request,
  context: { params: Promise<{ file: string[] }> }
) {
  const { file } = await context.params
  const key = `avatars/${file.join("/")}`

  try {
    const obj = await streamPhoto(key)
    if (!obj.Body) return new NextResponse("Not found", { status: 404 })

    const bytes = await obj.Body.transformToByteArray()

    const headers = new Headers()
    if (obj.ContentType) headers.set("Content-Type", obj.ContentType)
    headers.set("Content-Length", String(bytes.byteLength))
    headers.set("Cache-Control", "public, max-age=31536000, immutable")

    return new NextResponse(bytes, { headers })
  } catch {
    return new NextResponse("Not found", { status: 404 })
  }
}
