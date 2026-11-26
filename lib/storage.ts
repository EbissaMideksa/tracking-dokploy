
// ─────────────────────────────────────────────────────────────────────────────
// lib/storage.ts
// Backends: "local" | "minio" | "r2" | "filebase"
//
// MinIO stores files and serves them via nginx at /storage/...
// Relative paths are stored in the DB so every device resolves them correctly.
// R2 still uses absolute URLs (public CDN — no host ambiguity).
// ─────────────────────────────────────────────────────────────────────────────
import { writeFile, mkdir, unlink } from "fs/promises"
import path from "path"

type StorageBackend = "local" | "minio" | "r2" | "filebase"
const backend: StorageBackend = (process.env.PHOTO_STORAGE as StorageBackend) ?? "local"

// ── S3 client factory ─────────────────────────────────────────────────────────
function getS3Client() {
  const { S3Client } = require("@aws-sdk/client-s3")

  if (backend === "minio") {
    const endpoint        = process.env.MINIO_ENDPOINT
    const accessKeyId     = process.env.MINIO_ACCESS_KEY
    const secretAccessKey = process.env.MINIO_SECRET_KEY
    if (!endpoint || !accessKeyId || !secretAccessKey)
      throw new Error("MINIO_ENDPOINT / MINIO_ACCESS_KEY / MINIO_SECRET_KEY not set.")
    return new S3Client({
      region:         "us-east-1", // MinIO requires a region string; value doesn't matter
      endpoint,
      forcePathStyle: true,        // ← REQUIRED for MinIO
      credentials:    { accessKeyId, secretAccessKey },
    })
  }

  if (backend === "r2") {
    const accountId       = process.env.R2_ACCOUNT_ID
    const accessKeyId     = process.env.R2_ACCESS_KEY_ID
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
    if (!accountId || !accessKeyId || !secretAccessKey)
      throw new Error("R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY not set.")
    return new S3Client({
      region:      "auto",
      endpoint:    `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    })
  }

  if (backend === "filebase") {
    const { S3Client } = require("@aws-sdk/client-s3")
    const accessKeyId     = process.env.FILEBASE_ACCESS_KEY
    const secretAccessKey = process.env.FILEBASE_SECRET_KEY
    if (!accessKeyId || !secretAccessKey)
      throw new Error("FILEBASE_ACCESS_KEY / FILEBASE_SECRET_KEY not set.")
    return new S3Client({
      region:      "auto", // Filebase requires "auto" (or "us-east-1")
      endpoint:    "https://s3.filebase.io",
      credentials: { accessKeyId, secretAccessKey },
    })
  }

  throw new Error("getS3Client() called in local mode")
}

function getBucket(): string {
  const b =
    backend === "minio"      ? process.env.MINIO_BUCKET
    : backend === "r2"       ? process.env.R2_BUCKET
    : backend === "filebase" ? process.env.FILEBASE_BUCKET
    : undefined
  if (!b) throw new Error(`Bucket env var not set for backend "${backend}".`)
  return b
}

// Only used by R2 (absolute CDN URLs) and deletePhoto legacy cleanup
function getPublicUrl(): string {
  const u =
    backend === "minio"      ? process.env.MINIO_PUBLIC_URL
    : backend === "r2"       ? process.env.R2_PUBLIC_URL
    : backend === "filebase" ? process.env.FILEBASE_PUBLIC_URL
    : undefined
  if (!u) throw new Error(`Public URL env var not set for backend "${backend}".`)
  return u.replace(/\/$/, "")
}

// ── uploadPhoto ───────────────────────────────────────────────────────────────
export async function uploadPhoto(file: File, userId: string): Promise<string> {
  const mimeToExt: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png":  "png",
    "image/webp": "webp",
  }
  const ext = mimeToExt[file.type]
  if (!ext) throw new Error(`Unsupported image type: ${file.type}`)

  const filename = `${userId}-${Date.now()}.${ext}`
  const buffer   = Buffer.from(await file.arrayBuffer())

  // ── MinIO ─────────────────────────────────────────────────────────────────
  // Store a RELATIVE path so every device (phone, laptop, etc.) resolves it
  // against whatever host they used — no IP is baked into the DB.
  // nginx proxies: GET /storage/avatars/file.jpg → minio:9000/bucket/avatars/file.jpg
  if (backend === "minio") {
    const { PutObjectCommand } = require("@aws-sdk/client-s3")
    await getS3Client().send(
      new PutObjectCommand({
        Bucket:       getBucket(),
        Key:          `avatars/${filename}`,
        Body:         buffer,
        ContentType:  file.type,
        CacheControl: "public, max-age=31536000, immutable",
      })
    )
    // ← Relative path only — works on every device on every network
    return `/storage/avatars/${filename}`
  }

  // ── R2 ────────────────────────────────────────────────────────────────────
  // R2 has a stable public CDN hostname — absolute URL is fine here
  if (backend === "r2") {
    const { PutObjectCommand } = require("@aws-sdk/client-s3")
    await getS3Client().send(
      new PutObjectCommand({
        Bucket:       getBucket(),
        Key:          `avatars/${filename}`,
        Body:         buffer,
        ContentType:  file.type,
        CacheControl: "public, max-age=31536000, immutable",
      })
    )
    return `${getPublicUrl()}/avatars/${filename}`
  }

  // ── Filebase ──────────────────────────────────────────────────────────────
  // S3-compatible. Filebase's FREE tier disallows public buckets, so store a
  // RELATIVE path and serve via the app route /storage/avatars/... which streams
  // the object with server-side credentials (see app/storage/avatars/[...file]).
  if (backend === "filebase") {
    const { PutObjectCommand } = require("@aws-sdk/client-s3")
    await getS3Client().send(
      new PutObjectCommand({
        Bucket:       getBucket(),
        Key:          `avatars/${filename}`,
        Body:         buffer,
        ContentType:  file.type,
        CacheControl: "public, max-age=31536000, immutable",
      })
    )
    return `/storage/avatars/${filename}`
  }

  // ── local ─────────────────────────────────────────────────────────────────
  const uploadDir = path.join(process.cwd(), "public", "uploads", "avatars")
  await mkdir(uploadDir, { recursive: true })
  await writeFile(path.join(uploadDir, filename), buffer)
  return `/uploads/avatars/${filename}`
}

// ── deletePhoto ───────────────────────────────────────────────────────────────
export async function deletePhoto(url: string): Promise<void> {
  if (!url) return

  // ── MinIO ─────────────────────────────────────────────────────────────────
  if (backend === "minio") {
    let key: string

    if (url.startsWith("/storage/")) {
      // New format (relative): /storage/avatars/filename.jpg → avatars/filename.jpg
      key = url.slice("/storage/".length)
    } else if (url.startsWith("http")) {
      // Old format (absolute): https://host/storage/avatars/filename.jpg
      // Support this so old rows in the DB are cleaned up correctly
      try {
        const pathname = new URL(url).pathname   // "/storage/avatars/filename.jpg"
        if (!pathname.startsWith("/storage/")) return
        key = pathname.slice("/storage/".length) // "avatars/filename.jpg"
      } catch {
        return // unparseable URL — skip safely
      }
    } else {
      return // not our file
    }

    const { DeleteObjectCommand } = require("@aws-sdk/client-s3")
    await getS3Client().send(
      new DeleteObjectCommand({ Bucket: getBucket(), Key: key })
    )
    return
  }

  // ── R2 ────────────────────────────────────────────────────────────────────
  if (backend === "r2") {
    const publicBase = getPublicUrl()
    if (!url.startsWith(publicBase)) return
    const key = url.slice(publicBase.length + 1) // "avatars/filename.jpg"
    const { DeleteObjectCommand } = require("@aws-sdk/client-s3")
    await getS3Client().send(
      new DeleteObjectCommand({ Bucket: getBucket(), Key: key })
    )
    return
  }

  // ── Filebase ──────────────────────────────────────────────────────────────
  // Stored as relative "/storage/avatars/x.jpg" (served via the app route).
  if (backend === "filebase") {
    let key: string
    if (url.startsWith("/storage/")) {
      key = url.slice("/storage/".length)
    } else if (url.startsWith("http")) {
      try {
        const pathname = new URL(url).pathname
        if (!pathname.startsWith("/storage/")) return
        key = pathname.slice("/storage/".length)
      } catch {
        return
      }
    } else {
      return
    }
    const { DeleteObjectCommand } = require("@aws-sdk/client-s3")
    await getS3Client().send(
      new DeleteObjectCommand({ Bucket: getBucket(), Key: key })
    )
    return
  }

  // ── local ─────────────────────────────────────────────────────────────────
  if (!url.startsWith("/uploads/")) return
  const filePath = path.join(process.cwd(), "public", url)
  await unlink(filePath).catch(() => {})
}

// ── streamPhoto ─────────────────────────────────────────────────────────────
// Serves a private S3 object (Filebase free-tier bucket) to the browser via the
// /storage/avatars/[...file] route, using server-side credentials.
export async function streamPhoto(key: string) {
  if (backend !== "minio" && backend !== "r2" && backend !== "filebase")
    throw new Error("streamPhoto() requires an S3 backend (minio | r2 | filebase).")
  const { GetObjectCommand } = require("@aws-sdk/client-s3")
  return getS3Client().send(new GetObjectCommand({ Bucket: getBucket(), Key: key }))
}
