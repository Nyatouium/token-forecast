import test from 'node:test'
import assert from 'node:assert/strict'
import { buildIntegrationDiagnostics } from '../integration.js'
import { dshCapabilities, resolveDshService } from '../dsh-api.js'

test('integration diagnostics mark missing host services as degraded, not verified', () => {
  const report = buildIntegrationDiagnostics({}, { benchmarkSampleCount: 0, benchmarkStorageLoaded: true })
  assert.equal(report.hostStatus, 'degraded')
  assert.equal(report.liveDshVerified, false)
  assert.equal(report.required.agentLookup, false)
  assert.equal(report.benchmark.storageStatus, 'loaded')
})

test('integration diagnostics report available mocked DSH capabilities', () => {
  const ctx = {
    agents: { get() {}, list() {} },
    subagents: { listDescendants() {}, rootOf() {}, interrupt() {} },
    modelController: { catalog() {} },
    sessionController: { selectModel() {} },
    compaction: { compactNow() {} },
    sessions: { flush() {} },
    workingDirectory: { get() {} },
  }
  const report = buildIntegrationDiagnostics(ctx, {
    benchmarkSampleCount: 3, benchmarkStorageLoaded: true,
    sessionUsageCount: 2, subagentDiscovery: 'available',
  })
  assert.equal(report.hostStatus, 'connected')
  assert.equal(report.optional.compaction, true)
  assert.equal(report.optional.subagentDescendants, true)
  assert.equal(report.telemetry.usageStatus, 'observed')
  assert.equal(report.benchmark.sampleCount, 3)
  assert.equal(report.liveDshVerified, false)
})

test('DSH service resolver tolerates throwing getters and ctx.get', () => {
  const ctx = { get() { throw new Error('not in scope') } }
  Object.defineProperty(ctx, 'agents', { get() { throw new Error('getter failed') } })
  assert.equal(resolveDshService(ctx, 'agents'), undefined)
  assert.equal(dshCapabilities(ctx).agentLookup, false)
})

test('unknown subagent discovery stays explicitly unknown', () => {
  const report = buildIntegrationDiagnostics({}, { subagentDiscovery: 'maybe' })
  assert.equal(report.subagents.discovery, 'unknown')
})

test('integration diagnostics expose live verification only from explicit runtime evidence', () => {
  const runtimeValidation = {
    liveDshVerified: true,
    evidence: { requiredCapabilities: true, sessionReadVerified: true, storageRoundTrip: true },
  }
  const report = buildIntegrationDiagnostics({ agents: { get() {} } }, { runtimeValidation })
  assert.equal(report.liveDshVerified, true)
  assert.equal(report.runtimeValidation, runtimeValidation)
})

test('quality evaluator diagnostics default to unavailable and sanitize untrusted adapter metadata', () => {
  const missing = buildIntegrationDiagnostics({ agents: { get() {} } })
  assert.equal(missing.qualityEvaluator.verified, false)
  assert.equal(missing.qualityEvaluator.source, 'unavailable')
  const untrusted = buildIntegrationDiagnostics({ agents: { get() {} } }, {
    qualityEvaluator: { verified: true, source: 'user-input', evaluatorId: 'x'.repeat(150), rubricVersion: 'v1' },
  })
  assert.equal(untrusted.qualityEvaluator.verified, false)
  assert.equal(untrusted.qualityEvaluator.source, 'unverified')
  assert.equal(untrusted.qualityEvaluator.evaluatorId.length, 100)
})
