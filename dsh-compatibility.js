/**
 * Stage 15: dependency-free DSH compatibility inspection.
 * This module intentionally does not import DSH packages or invent host APIs.
 * It checks declared peer ranges and reports only capabilities observed on ctx.
 */
import { dshCapabilities } from './dsh-api.js'

const PEER_NAMES = Object.freeze([
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-typert-protocol',
])

function parseVersion(value) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(value ?? ''))
  return match ? { major: +match[1], minor: +match[2], patch: +match[3], prerelease: match[4] ?? '' } : null
}

function satisfiesDeclaredRange(version, range) {
  const actual = parseVersion(version)
  const expected = String(range ?? '').trim()
  if (!actual || !expected) return false
  const operator = expected[0] === '^' || expected[0] === '~' ? expected[0] : ''
  const target = parseVersion(operator ? expected.slice(1) : expected)
  if (!target) return false
  const compare = (a, b) => a.major - b.major || a.minor - b.minor || a.patch - b.patch || (a.prerelease === b.prerelease ? 0 : a.prerelease ? -1 : 1)
  if (!operator) return compare(actual, target) === 0
  if (compare(actual, target) < 0) return false
  if (operator === '~') return actual.major === target.major && actual.minor === target.minor
  if (target.major > 0) return actual.major === target.major
  if (target.minor > 0) return actual.major === 0 && actual.minor === target.minor
  return actual.major === 0 && actual.minor === 0 && actual.patch === target.patch
}

export function inspectDshCompatibility({ packageJson = {}, installedVersions = {}, ctx = null } = {}) {
  const declared = packageJson.peerDependencies ?? {}
  const peers = PEER_NAMES.map(name => {
    const expected = declared[name] ?? null
    const actual = installedVersions[name] ?? null
    const status = !actual ? 'missing' : !expected ? 'undeclared' : satisfiesDeclaredRange(actual, expected) ? 'compatible' : 'incompatible'
    return { name, expected, actual, status }
  })
  const capabilities = dshCapabilities(ctx)
  const requiredCapabilities = ['agentLookup']
  const missingRequiredCapabilities = requiredCapabilities.filter(name => capabilities[name] !== true)
  const incompatible = peers.some(peer => peer.status === 'incompatible' || peer.status === 'undeclared')
  const missing = peers.some(peer => peer.status === 'missing')
  const status = incompatible ? 'incompatible' : missing || missingRequiredCapabilities.length ? 'incomplete' : 'peer-compatible-host-capabilities-observed'
  return {
    checkedAt: Date.now(),
    status,
    peers,
    capabilities,
    requiredCapabilities,
    missingRequiredCapabilities,
    note: status === 'peer-compatible-host-capabilities-observed'
      ? 'Peer versions satisfy declared ranges and required service methods were observed on the supplied host context. This is not a full session end-to-end test.'
      : 'Compatibility is incomplete or incompatible. No DSH runtime or production-savings claim is authorized.',
  }
}

export { PEER_NAMES, satisfiesDeclaredRange }
