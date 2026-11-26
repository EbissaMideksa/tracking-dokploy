"use client"

import { useEffect, useState } from "react"

type StoredFile = {
  id: string
  name: string
  originalName: string
  mimeType: string
  size: number
  url: string
  category: string
  notes?: string | null
  createdAt: string
  uploadedBy?: { id: string; name: string; email: string } | null
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function StoragePage() {
  const [files, setFiles] = useState<StoredFile[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [q, setQ] = useState("")
  const [category, setCategory] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [notes, setNotes] = useState("")
  const [error, setError] = useState("")

  async function load() {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set("q", q.trim())
      if (category.trim()) params.set("category", category.trim())
      const res = await fetch(`/api/storage/files?${params.toString()}`, { cache: "no-store" })
      const data = await res.json()
      setFiles(data.files || [])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  async function upload(e: React.FormEvent) {
    e.preventDefault()
    if (!file) return
    setUploading(true)
    setError("")
    try {
      const fd = new FormData()
      fd.append("file", file)
      fd.append("category", category || "general")
      fd.append("notes", notes)
      const res = await fetch("/api/storage/files", { method: "POST", body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Upload failed")
      setFile(null)
      setNotes("")
      await load()
    } catch (err: any) {
      setError(err.message || "Upload failed")
    } finally {
      setUploading(false)
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this file?")) return
    const res = await fetch(`/api/storage/files/${id}`, { method: "DELETE" })
    if (res.ok) setFiles((prev) => prev.filter((f) => f.id !== id))
  }

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Storage</h1>
          <p className="text-sm text-slate-500">Upload and manage files for the asset tracking app.</p>
        </div>
      </div>

      <form onSubmit={upload} className="bg-white border border-slate-200 rounded-xl p-4 grid gap-3 md:grid-cols-4 items-end">
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-600 mb-1">File</label>
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Category</label>
          <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="general, invoice, manual..." className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
        </div>
        <button disabled={!file || uploading} className="bg-blue-600 text-white rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50">
          {uploading ? "Uploading..." : "Upload"}
        </button>
        <div className="md:col-span-4">
          <label className="block text-xs font-semibold text-slate-600 mb-1">Notes (optional)</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
        </div>
        {error && <div className="md:col-span-4 text-sm text-red-600">{error}</div>}
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex gap-2 flex-wrap items-center">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files..." className="border border-slate-300 rounded-lg px-3 py-2 text-sm w-64 max-w-full" />
        <button onClick={load} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">Search</button>
        <button onClick={() => { setQ(""); setCategory(""); setTimeout(load, 0) }} className="text-sm text-slate-500">Clear</button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="text-left px-4 py-3">Name</th>
                <th className="text-left px-4 py-3">Category</th>
                <th className="text-left px-4 py-3">Size</th>
                <th className="text-left px-4 py-3">Uploaded by</th>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">Loading...</td></tr>
              ) : files.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No files uploaded.</td></tr>
              ) : files.map((f) => (
                <tr key={f.id} className="border-t border-slate-100">
                  <td className="px-4 py-3">
                    <a href={f.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline font-medium">{f.originalName}</a>
                    {f.notes && <div className="text-xs text-slate-400">{f.notes}</div>}
                  </td>
                  <td className="px-4 py-3">{f.category}</td>
                  <td className="px-4 py-3">{formatBytes(f.size)}</td>
                  <td className="px-4 py-3">{f.uploadedBy?.name || "—"}</td>
                  <td className="px-4 py-3">{new Date(f.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">
                    <a href={f.url} download className="text-slate-600 hover:text-blue-600 mr-3">Download</a>
                    <button onClick={() => remove(f.id)} className="text-red-600 hover:text-red-700">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
