import test from 'node:test'
import assert from 'node:assert/strict'
import { buildProductionReadiness, PRODUCTION_MIN_REPEATS_PER_COHORT } from '../validation.js'

const connected = {
  hostStatus: 'connected', required: { agentLookup: true },
  benchmark: { storageStatus: 'loaded' }, telemetry: { providerUsageRows: 2 }, liveDshVerified: false,
}
const repeatedPair = {
  baselineSampleCount: 3, optimizedSampleCount: 3,
  baseline: { qualityCoverage: 1 }, optimized: { qualityCoverage: 1 },
  fullCostSavingPercent: 8.5, qualityDelta: 0,
  independentQualityCoverage: 1, independentQualityEvaluatorId: 'qa-adapter',
  independentQualityRubricVersion: 'v1', independentQualityDelta: 0,
}
const verifiedEvaluator = { verified: true, source: 'trusted-adapter', evaluatorId: 'qa-adapter', rubricVersion: 'v1' }

test('production gate requires repeated runs and exposes the threshold', () => {
  const report = buildProductionReadiness({ integration: connected, benchmark: { matchedTasks: 1, pairs: [{ ...repeatedPair, baselineSampleCount: 1 }] } })
  assert.equal(PRODUCTION_MIN_REPEATS_PER_COHORT, 3)
  assert.equal(report.status, 'host-validation-required')
  assert.equal(report.checks.find(item => item.id === 'repeated-matched-benchmark').status, 'warning')
})

test('provider-cost comparison alone does not count as full-task savings', () => {
  const report = buildProductionReadiness({ integration: connected, benchmark: { matchedTasks: 1, pairs: [{ ...repeatedPair, fullCostSavingPercent: null }] } })
  assert.equal(report.measuredSavingsAvailable, false)
  assert.equal(report.checks.find(item => item.id === 'full-task-cost').status, 'warning')
})

test('full task savings with human quality feedback is not enough without independent evaluator and live DSH', () => {
  const report = buildProductionReadiness({
    integration: { ...connected, liveDshVerified: true },
    benchmark: { matchedTasks: 1, pairs: [repeatedPair] },
  })
  assert.equal(report.measuredSavingsAvailable, true)
  assert.equal(report.productionValidated, false)
  assert.equal(report.checks.find(item => item.id === 'independent-quality-evaluator').status, 'not-verified')
})

test('all production evidence gates must pass before production validation', () => {
  const report = buildProductionReadiness({
    integration: { ...connected, liveDshVerified: true, qualityEvaluator: verifiedEvaluator },
    benchmark: { matchedTasks: 1, pairs: [repeatedPair] },
  })
  assert.equal(report.status, 'production-evidence-available')
  assert.equal(report.productionValidated, true)
  assert.equal(report.productionClaimAvailable, true)
})

test('quality regression blocks production evidence even with full cost coverage', () => {
  const report = buildProductionReadiness({
    integration: { ...connected, liveDshVerified: true, qualityEvaluator: verifiedEvaluator },
    benchmark: { matchedTasks: 1, pairs: [{ ...repeatedPair, qualityDelta: -0.5 }] },
  })
  assert.equal(report.productionValidated, false)
  assert.equal(report.checks.find(item => item.id === 'human-quality-feedback').status, 'warning')
})

test('unverified evaluator identity is never accepted as independent quality evidence', () => {
  const report = buildProductionReadiness({
    integration: { ...connected, liveDshVerified: true, qualityEvaluator: { ...verifiedEvaluator, verified: false } },
    benchmark: { matchedTasks: 1, pairs: [repeatedPair] },
  })
  assert.equal(report.productionValidated, false)
})

test('evaluator identity without complete per-pair evaluations does not pass the gate', () => {
  const report = buildProductionReadiness({
    integration: { ...connected, liveDshVerified: true, qualityEvaluator: verifiedEvaluator },
    benchmark: { matchedTasks: 1, pairs: [{ ...repeatedPair, independentQualityCoverage: 0 }] },
  })
  assert.equal(report.productionValidated, false)
})
