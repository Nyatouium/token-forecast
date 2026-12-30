import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectDshCompatibility, satisfiesDeclaredRange, PEER_NAMES } from '../dsh-compatibility.js'

const pkg = { peerDependencies: {
  '@deepseek-ai/cordis': '~4.3.0',
  '@deepseek-ai/dsh-tools': '0.4.0-rc.1',
  '@deepseek-ai/dsh-typert-protocol': '0.4.0-rc.1',
} }
const versions = {
  '@deepseek-ai/cordis': '4.3.8',
  '@deepseek-ai/dsh-tools': '0.4.0-rc.1',
  '@deepseek-ai/dsh-typert-protocol': '0.4.0-rc.1',
}

test('declared peer ranges handle exact, tilde and caret ranges', () => {
  assert.equal(satisfiesDeclaredRange('4.3.9', '~4.3.0'), true)
  assert.equal(satisfiesDeclaredRange('4.4.0', '~4.3.0'), false)
  assert.equal(satisfiesDeclaredRange('0.4.0-rc.1', '0.4.0-rc.1'), true)
  assert.equal(satisfiesDeclaredRange('2.1.0', '^2.0.0'), true)
  assert.equal(satisfiesDeclaredRange('3.0.0', '^2.0.0'), false)
})

test('compatible peers plus observed required host method produce limited compatibility status', () => {
  const report = inspectDshCompatibility({ packageJson: pkg, installedVersions: versions, ctx: { agents: { get() {} } } })
  assert.equal(report.status, 'peer-compatible-host-capabilities-observed')
  assert.deepEqual(report.missingRequiredCapabilities, [])
  assert.equal(report.peers.length, PEER_NAMES.length)
})

test('missing packages and missing host capabilities remain incomplete', () => {
  const report = inspectDshCompatibility({ packageJson: pkg, installedVersions: {}, ctx: {} })
  assert.equal(report.status, 'incomplete')
  assert.ok(report.peers.every(peer => peer.status === 'missing'))
  assert.deepEqual(report.missingRequiredCapabilities, ['agentLookup'])
})

test('out-of-range installed peer is explicitly incompatible', () => {
  const report = inspectDshCompatibility({ packageJson: pkg, installedVersions: { ...versions, '@deepseek-ai/cordis': '4.4.0' }, ctx: { agents: { get() {} } } })
  assert.equal(report.status, 'incompatible')
  assert.equal(report.peers[0].status, 'incompatible')
})

test('undeclared peer version cannot be accepted as compatible', () => {
  const report = inspectDshCompatibility({ packageJson: { peerDependencies: {} }, installedVersions: versions, ctx: { agents: { get() {} } } })
  assert.equal(report.status, 'incompatible')
  assert.ok(report.peers.every(peer => peer.status === 'undeclared'))
})
