import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeBenchmarkEvidence } from '../analysis.js'
const make = (variant, n, cost, quality = 4) => ({ taskKey: 'same-task', variant, modelIds: ['deepseek-v4'], modelCoverage: true, usage: { knownCostCny: cost, costCoverage: 1 }, subagentCostCny: 0, compactionCostCny: 0, qualityScore: quality, id: `${variant}-${n}` })

test('Stage 9 permits descriptive savings only with repeated, matched, complete and quality-preserving evidence', () => {
  const samples = [1, 2, 3].map(n => make('baseline', n, 1, 4)).concat([1, 2, 3].map(n => make('optimized', n, 0.8, 4)))
  const report = analyzeBenchmarkEvidence(samples)
  assert.equal(report.eligibleTaskCount, 1)
  assert.equal(report.measuredSavingsClaimAllowed, true)
  assert.equal(report.medianOfEligibleTaskSavingsPercent, 20)
})

test('Stage 9 blocks savings with too few runs', () => {
  const report = analyzeBenchmarkEvidence([make('baseline', 1, 1), make('optimized', 1, 0.5)])
  assert.equal(report.measuredSavingsClaimAllowed, false)
  assert.ok(report.tasks[0].reasons.includes('insufficient-repeated-runs'))
})

test('Stage 9 blocks savings when quality regresses beyond tolerance', () => {
  const samples = [1, 2, 3].map(n => make('baseline', n, 1, 4)).concat([1, 2, 3].map(n => make('optimized', n, 0.5, 3)))
  const report = analyzeBenchmarkEvidence(samples)
  assert.equal(report.measuredSavingsClaimAllowed, false)
  assert.ok(report.tasks[0].reasons.includes('quality-regression'))
})

test('Stage 9 blocks savings when cost coverage or model identity is incomplete', () => {
  const samples = [1, 2, 3].map(n => make('baseline', n, 1)).concat([1, 2, 3].map(n => ({ ...make('optimized', n, 0.5), modelCoverage: false })))
  const report = analyzeBenchmarkEvidence(samples)
  assert.equal(report.measuredSavingsClaimAllowed, false)
  assert.ok(report.tasks[0].reasons.includes('model-identity-missing-or-mismatched'))
})

test('Stage 9 validates analysis options', () => {
  assert.throws(() => analyzeBenchmarkEvidence([], { minSamplesPerVariant: 1 }), /minSamplesPerVariant/)
  assert.throws(() => analyzeBenchmarkEvidence([], { maxQualityRegression: -1 }), /maxQualityRegression/)
})

test('benchmark carries independent evaluator coverage only when both cohorts use the same evaluator and rubric', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  const mk = (variant, score) => createBenchmarkSample({
    sessionId: `${variant}-${score}`, taskKey: 'same-task', variant,
    records: [{ source: 'provider', model: 'deepseek-v4', inputTokens: 10, outputTokens: 5, costCny: 0.1 }],
    metrics: { independentQualityEvaluation: {
      available: true, verified: true, score, evaluatorId: 'reviewer', rubricVersion: 'r1',
    } },
  })
  const comparison = compareBenchmarkSamples([mk('baseline', 4.5), mk('optimized', 4.5)])
  assert.equal(comparison.pairs[0].baseline.independentQualityCoverage, 1)
  assert.equal(comparison.pairs[0].independentQualityEvaluatorId, 'reviewer')
  assert.equal(comparison.pairs[0].independentQualityRubricVersion, 'r1')
  assert.equal(comparison.pairs[0].independentQualityDelta, 0)
})

test('benchmark with mismatched evaluator identity cannot claim independent quality delta', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  const mk = (variant, evaluatorId) => createBenchmarkSample({
    sessionId: `${variant}-${evaluatorId}`, taskKey: 'same-task', variant,
    records: [{ source: 'provider', model: 'deepseek-v4', inputTokens: 10, outputTokens: 5, costCny: 0.1 }],
    metrics: { independentQualityEvaluation: {
      available: true, verified: true, score: 4, evaluatorId, rubricVersion: 'r1',
    } },
  })
  const comparison = compareBenchmarkSamples([mk('baseline', 'reviewer-a'), mk('optimized', 'reviewer-b')])
  assert.equal(comparison.pairs[0].independentQualityDelta, null)
})
