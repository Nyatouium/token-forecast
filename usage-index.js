/**
 * Incremental spend index for SmartECO dynamic thresholds.
 *
 * The expensive work is reading, decompressing and JSON-parsing every local
 * Session log. This module keeps a per-file cache keyed by size + mtime, so
 * unchanged logs are not read again. Session analysis runs over cached records
 * and aggregation/percentiles stay in memory and are cheap. Filesystem work is
 * asynchronous so it does not block the DSH Host event loop; Host debounces
 * and serializes runs.
 */
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

const SESSION_FILE_NAMES = new Set(['session.v4.jsonl.zstd', 'session.v4.jsonl'])

function parseRecords(text) {
  const records = []
  for (const line of text.split('\n')) {
    if (line.length === 0) continue
    try { records.push(JSON.parse(line)) } catch { /* skip a damaged line */ }
  }
  return records
}

/** Collect candidate session log paths without following symlinks or reading files. */
async function listSessionFiles(sessionsDir, limit = 20000) {
  const files = []
  const stack = [sessionsDir]
  while (stack.length > 0 && files.length < limit) {
    const dir = stack.pop()
    let entries
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { continue }
    for (const entry of entries) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
        stack.push(path)
      } else if (SESSION_FILE_NAMES.has(entry.name)) {
        files.push(path)
      }
    }
  }
  return files
}

export class UsageIndex {
  /** @param {string} sessionsDir */
  constructor(sessionsDir = '') {
    this.sessionsDir = sessionsDir
    /** @type {Map<string, { size: number, mtimeMs: number, records: object[] | null }>} */
    this.files = new Map()
    this.lastScanAt = 0
    this.lastStats = { files: 0, changed: 0, dropped: 0 }
  }

  /**
   * Scan session logs incrementally. Unchanged files are skipped without
   * reading; changed files are read, decompressed and parsed once. Returns the
   * raw per-session analyses for the caller's aggregator.
   * @param {{ sessionsDir?: string }} options
   */
  async scan(options = {}) {
    const dir = options.sessionsDir ?? this.sessionsDir
    const paths = await listSessionFiles(dir)
    const seen = new Set()
    const toRead = []
    for (const path of paths) {
      seen.add(path)
      let info
      try { info = await stat(path) } catch { continue }
      const cached = this.files.get(path)
      if (cached !== undefined && cached.size === info.size && cached.mtimeMs === info.mtimeMs) continue
      toRead.push({ path, size: info.size, mtimeMs: info.mtimeMs })
    }
    // Bound concurrency so a large history does not explode memory or I/O.
    const concurrency = 4
    let cursor = 0
    const worker = async () => {
      while (cursor < toRead.length) {
        const item = toRead[cursor++]
        let records = null
        try {
          const buffer = await readFile(item.path)
          const text = item.path.endsWith('.zstd') ? zstdDecompressSync(buffer).toString('utf8') : buffer.toString('utf8')
          records = parseRecords(text)
        } catch { records = null }
        this.files.set(item.path, { size: item.size, mtimeMs: item.mtimeMs, records })
      }
    }
    await Promise.all(Array.from({ length: concurrency }, worker))

    for (const path of [...this.files.keys()]) {
      if (!seen.has(path)) this.files.delete(path)
    }
    this.lastScanAt = Date.now()
    this.lastStats = {
      files: seen.size,
      changed: toRead.length,
      stored: this.files.size,
    }
    return this.sessionsSync()
  }

  /** Cached analyses for every stored file, one node per live log. */
  sessionsSync() {
    const output = []
    for (const [path, cached] of this.files) {
      if (cached.records === null) continue
      const header = cached.records.find(record => record?.type === 'session') ?? {}
      const id = typeof header.id === 'string' && header.id.length > 0 ? header.id : path
      const parentSession = typeof header.parentSession === 'string' && header.parentSession.length > 0 ? header.parentSession : null
      const depth = Number.isSafeInteger(header.delegationDepth) ? header.delegationDepth : (parentSession === null ? 0 : 1)
      output.push({ id, parentSession, depth, records: cached.records })
    }
    return output
  }
}
