/** Host-side DSH preflight. Package resolution is evidence of availability, not a live session test. */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve, dirname, parse, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectDshCompatibility } from '../dsh-compatibility.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const require = createRequire(import.meta.url)
const installedVersions = {}
const resolution = {}

function findPackageJson(entry, packageName) {
  let dir = dirname(entry)
  const rootPath = parse(dir).root
  while (dir !== rootPath) {
    const candidate = join(dir, 'package.json')
    try {
      const metadata = JSON.parse(readFileSync(candidate, 'utf8'))
      if (metadata.name === packageName) return metadata
    } catch { /* continue walking */ }
    dir = dirname(dir)
  }
  return null
}

for (const name of Object.keys(pkg.peerDependencies ?? {})) {
  try {
    const entry = require.resolve(name)
    const metadata = findPackageJson(entry, name)
    installedVersions[name] = metadata?.version ?? null
    resolution[name] = { resolved: true, entry, version: metadata?.version ?? null }
  } catch (error) {
    resolution[name] = { resolved: false, errorCode: error?.code ?? 'RESOLUTION_FAILED' }
  }
}

const report = inspectDshCompatibility({ packageJson: pkg, installedVersions })
report.nodeVersion = process.versions.node
report.packageResolution = resolution
report.liveSessionTest = 'not-run'
report.savingsEvidence = 'not-measured'
console.log(JSON.stringify(report, null, 2))
if (report.status === 'incompatible') process.exitCode = 3
else if (report.status !== 'peer-compatible-host-capabilities-observed') process.exitCode = 2
