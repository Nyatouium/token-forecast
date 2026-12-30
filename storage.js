/** Small JSON-file stores for settings and the agent-written expense chronology. */
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'

/**
 * Locate the DSH home and a plugin-private data directory beneath it.
 * The profile lives at <dshHome>/profiles/<name>; DSH_PROFILE_DIR names it.
 */
export function resolveDataDir() {
  let home
  if (typeof process.env.DSH_PROFILE_DIR === 'string' && process.env.DSH_PROFILE_DIR.length > 0) {
    home = resolve(process.env.DSH_PROFILE_DIR, '..', '..')
  } else if (typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.length > 0) {
    home = resolve(process.env.DSH_HOME)
  } else {
    home = join(homedir(), '.dsh')
  }
  return join(home, 'token-forecast')
}

export function readJsonSync(file, fallback) {
  try {
    if (!existsSync(file)) return fallback
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

/** Atomic durable JSON write: temp file in the same directory, then rename. */
export async function writeJsonAtomic(file, value) {
  const dir = dirname(file)
  await mkdir(dir, { recursive: true })
  const temporary = join(dir, `.${randomUUID()}.tmp`)
  await writeFile(temporary, JSON.stringify(value, null, 2), 'utf8')
  await rename(temporary, file)
}

export function ensureDirSync(dir) {
  try { mkdirSync(dir, { recursive: true }) } catch { /* reported when a file write fails */ }
}
