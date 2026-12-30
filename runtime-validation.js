/**
 * Stage 8: conservative live-runtime evidence.
 * This probe is called only after the plugin has successfully read a real DSH
 * session. It performs a short-lived write/read/delete in the plugin data dir;
 * it never changes benchmark data, invokes a model, or mutates a session.
 */
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { dshCapabilities } from './dsh-api.js'

export async function runLiveDshValidation(ctx, {
  dataDir,
  sessionReadVerified = false,
} = {}) {
  const capabilities = dshCapabilities(ctx)
  const requiredCapabilities = capabilities.agentLookup === true
  let storageRoundTrip = false
  let storageError = null
  let probeFile = null

  if (typeof dataDir === 'string' && dataDir.length > 0) {
    probeFile = join(dataDir, `.token-forecast-runtime-probe-${randomUUID()}.tmp`)
    const marker = `token-forecast:${randomUUID()}`
    try {
      await writeFile(probeFile, marker, { encoding: 'utf8', flag: 'wx' })
      storageRoundTrip = (await readFile(probeFile, 'utf8')) === marker
    } catch (error) {
      storageError = error instanceof Error ? error.message : String(error)
    } finally {
      if (probeFile) {
        try { await unlink(probeFile) } catch (error) {
          if (error?.code !== 'ENOENT' && storageError === null) storageError = `cleanup: ${error instanceof Error ? error.message : String(error)}`
          storageRoundTrip = false
        }
      }
    }
  } else {
    storageError = 'Plugin data directory was not provided.'
  }

  const liveDshVerified = requiredCapabilities && sessionReadVerified === true && storageRoundTrip
  return {
    checkedAt: Date.now(),
    mode: 'live-readonly-probe',
    liveDshVerified,
    evidence: {
      requiredCapabilities,
      sessionReadVerified: sessionReadVerified === true,
      storageRoundTrip,
    },
    storageError,
    note: liveDshVerified
      ? 'A real session read, required DSH capability, and plugin-storage round trip succeeded in the active runtime. This does not establish benchmark savings.'
      : 'Live runtime evidence is incomplete; no production savings claim is authorized.',
  }
}
