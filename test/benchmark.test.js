import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeUsageRecord, summarizeUsage, compareBenchmark, cacheMetrics, resolveSupportedReasoningEffort } from '../benchmark.js'

test('usage normalization does not invent provider source or cost', () => {
  const value = normalizeUsageRecord({ inputTokens: 10, outputTokens: 4 })
  assert.equal(value.source, 'unknown')
  assert.equal(value.costCny, null)
  assert.equal(value.totalTokens, 14)
})

test('cache metrics use provider-reported values', () => {
  const result = cacheMetrics([
    { inputTokens: 100, cacheReadTokens: 300, cacheWriteTokens: 20, source: 'provider' },
  ])
  assert.equal(result.hitRatio, 0.75)
  assert.equal(result.verified, true)
})

test('benchmark refuses to claim cost saving without complete cost coverage', () => {
  const result = compareBenchmark({
    baseline: [{ inputTokens: 100, outputTokens: 20, source: 'provider' }],
    optimized: [{ inputTokens: 70, outputTokens: 20, source: 'provider' }],
    matched: true,
  })
  assert.equal(result.inputTokenChangePercent, 30)
  assert.equal(result.costChangePercent, null)
  assert.equal(result.conclusion, 'matched-provider-usage-cost-unavailable')
})

test('benchmark reports measured cost only with full cost coverage', () => {
  const result = compareBenchmark({
    baseline: [{ inputTokens: 100, outputTokens: 20, costCny: 1, source: 'provider', model: 'deepseek-v4' }],
    optimized: [{ inputTokens: 70, outputTokens: 20, costCny: 0.7, source: 'provider', model: 'deepseek-v4' }],
    matched: true,
  })
  assert.equal(result.costChangePercent, 30)
  assert.equal(result.conclusion, 'matched-measured-cost')
})

test('reasoning effort must exist in the supplied model catalog', () => {
  assert.equal(resolveSupportedReasoningEffort({ reasoningEfforts: ['low', 'high'] }, ['medium', 'high']), 'high')
  assert.equal(resolveSupportedReasoningEffort({ reasoningEfforts: ['low'] }, ['high']), null)
  assert.equal(resolveSupportedReasoningEffort({}, ['high']), null)
})


test('DSH analyzed turns become measured usage rows and empty turns are omitted', async () => {
  const { usageRecordsFromTurns } = await import('../benchmark.js')
  const rows = usageRecordsFromTurns([
    { turn: 1, modelId: 'deepseek-v4.1-flash', startTime: 100, usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 40, cacheWriteTokens: 5, reasoningTokens: 2, costCny: 0.01 } },
    { turn: 2, usage: { inputTokens: 0, outputTokens: 0, costCny: 0 } },
  ])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].source, 'provider')
  assert.equal(rows[0].cacheReadTokens, 40)
  assert.equal(rows[0].costCny, 0.01)
})

test('benchmark samples require explicit matched task identity and variant', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  assert.throws(() => createBenchmarkSample({ sessionId: 's', variant: 'baseline' }), /taskKey/)
  const baseline = createBenchmarkSample({ sessionId: 's1', taskKey: 'build-widget', variant: 'baseline', records: [{ inputTokens: 100, outputTokens: 20, costCny: 1, source: 'provider', model: 'deepseek-v4' }] })
  const optimized = createBenchmarkSample({ sessionId: 's2', taskKey: 'build-widget', variant: 'optimized', records: [{ inputTokens: 70, outputTokens: 20, costCny: 0.7, source: 'provider', model: 'deepseek-v4' }] })
  const unmatched = createBenchmarkSample({ sessionId: 's3', taskKey: 'other-task', variant: 'optimized', records: [{ inputTokens: 1, source: 'provider', model: 'deepseek-v4' }] })
  const result = compareBenchmarkSamples([baseline, optimized, unmatched])
  assert.equal(result.matchedTasks, 1)
  assert.equal(result.pairs[0].inputTokenSavingPercent, 30)
  assert.equal(result.pairs[0].providerCostSavingPercent, 30)
  assert.equal(result.pairs[0].fullCostSavingPercent, null)
  assert.equal(result.pairs[0].evidence, 'matched-provider-cost')
})

test('benchmark never claims measured cost when either cohort has incomplete cost coverage', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  const a = createBenchmarkSample({ sessionId: 'a', taskKey: 'same', variant: 'baseline', records: [{ inputTokens: 20, source: 'provider', model: 'deepseek-v4' }] })
  const b = createBenchmarkSample({ sessionId: 'b', taskKey: 'same', variant: 'optimized', records: [{ inputTokens: 10, costCny: 0.1, source: 'provider', model: 'deepseek-v4' }] })
  const result = compareBenchmarkSamples([a, b])
  assert.equal(result.pairs[0].fullCostSavingPercent, null)
  assert.equal(result.pairs[0].evidence, 'matched-usage-cost-incomplete')
})


test('full task cost is withheld until subagent and compaction costs are measured', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  const records = [{ inputTokens: 100, outputTokens: 20, costCny: 1, source: 'provider', model: 'deepseek-v4' }]
  const baseline = createBenchmarkSample({ sessionId: 'base-full', taskKey: 'same-full', variant: 'baseline', records, metrics: { subagentCostCny: 0, compactionCostCny: 0 } })
  const optimized = createBenchmarkSample({ sessionId: 'opt-full', taskKey: 'same-full', variant: 'optimized', records: [{ ...records[0], costCny: 0.7 }], metrics: { subagentCostCny: 0, compactionCostCny: 0 } })
  const result = compareBenchmarkSamples([baseline, optimized])
  assert.equal(result.pairs[0].providerCostSavingPercent, 30)
  assert.equal(result.pairs[0].fullCostSavingPercent, 30)
  assert.equal(result.pairs[0].evidence, 'matched-full-task-cost')
})


test('full task cost requires complete subagent and compaction coverage for every sample', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  const usage = [{ inputTokens: 10, costCny: 1, source: 'provider', model: 'deepseek-v4' }]
  const baselineA = createBenchmarkSample({ sessionId: 'base-a', taskKey: 'coverage', variant: 'baseline', records: usage, metrics: { subagentCostCny: 0, compactionCostCny: 0 } })
  const baselineB = createBenchmarkSample({ sessionId: 'base-b', taskKey: 'coverage', variant: 'baseline', records: usage, metrics: { subagentCostCny: 0, compactionCostCny: null } })
  const optimized = createBenchmarkSample({ sessionId: 'opt-a', taskKey: 'coverage', variant: 'optimized', records: usage, metrics: { subagentCostCny: 0, compactionCostCny: 0 } })
  const result = compareBenchmarkSamples([baselineA, baselineB, optimized])
  assert.equal(result.pairs[0].fullCostSavingPercent, null)
  assert.equal(result.pairs[0].baseline.compactionCostCoverage, 0.5)
})


test('benchmark comparison refuses savings claims when model identity is missing or different', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  const baseline = createBenchmarkSample({ sessionId: 'model-base', taskKey: 'same-task', variant: 'baseline', records: [{ inputTokens: 100, costCny: 1, source: 'provider', model: 'deepseek-v4' }] })
  const optimizedUnknown = createBenchmarkSample({ sessionId: 'model-opt-unknown', taskKey: 'same-task', variant: 'optimized', records: [{ inputTokens: 50, costCny: 0.5, source: 'provider' }] })
  const unknownResult = compareBenchmarkSamples([baseline, optimizedUnknown]).pairs[0]
  assert.equal(unknownResult.sameModels, false)
  assert.equal(unknownResult.inputTokenSavingPercent, null)
  assert.equal(unknownResult.providerCostSavingPercent, null)
  assert.equal(unknownResult.evidence, 'model-identity-unverified-or-mismatched')

  const optimizedDifferent = createBenchmarkSample({ sessionId: 'model-opt-different', taskKey: 'same-task', variant: 'optimized', records: [{ inputTokens: 50, costCny: 0.5, source: 'provider', model: 'deepseek-v5' }] })
  const differentResult = compareBenchmarkSamples([baseline, optimizedDifferent]).pairs[0]
  assert.equal(differentResult.sameModels, false)
  assert.equal(differentResult.providerCostSavingPercent, null)
})

test('benchmark sample validates quality score and rejects non-array usage rows', async () => {
  const { createBenchmarkSample } = await import('../benchmark.js')
  assert.throws(() => createBenchmarkSample({ sessionId: 's', taskKey: 'k', variant: 'baseline', metrics: { qualityScore: 6 } }), /qualityScore/)
  assert.throws(() => createBenchmarkSample({ sessionId: 's', taskKey: 'k', variant: 'baseline', records: {} }), /records/)
})

test('benchmark reports cache-hit delta only for the same verified model set', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  const baseline = createBenchmarkSample({ sessionId: 'cache-base', taskKey: 'cache-task', variant: 'baseline', records: [{ inputTokens: 100, cacheReadTokens: 100, source: 'provider', model: 'deepseek-v4' }] })
  const optimized = createBenchmarkSample({ sessionId: 'cache-opt', taskKey: 'cache-task', variant: 'optimized', records: [{ inputTokens: 100, cacheReadTokens: 300, source: 'provider', model: 'deepseek-v4' }] })
  const pair = compareBenchmarkSamples([baseline, optimized]).pairs[0]
  assert.equal(pair.sameModels, true)
  assert.equal(pair.cacheHitRatioDelta, 0.25)
})

test('Stage 6 persistence format survives a JSON restart round-trip', async () => {
  const { createBenchmarkSample, compareBenchmarkSamples } = await import('../benchmark.js')
  const { mkdtemp, readFile, rm } = await import('node:fs/promises')
  const { writeJsonAtomic, readJsonSync } = await import('../storage.js')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = await mkdtemp(join(tmpdir(), 'token-forecast-stage6-'))
  const file = join(dir, 'benchmark-samples.json')
  try {
    const sample = createBenchmarkSample({ sessionId: 'restart-s', taskKey: 'restart-task', variant: 'baseline', records: [{ inputTokens: 10, outputTokens: 2, costCny: 0.01, source: 'provider', model: 'deepseek-v4' }] })
    await writeJsonAtomic(file, { version: 1, samples: [sample] })
    const restored = readJsonSync(file, null)
    assert.equal(restored.version, 1)
    assert.equal(restored.samples[0].sessionId, 'restart-s')
    assert.equal(compareBenchmarkSamples(restored.samples).matchedTasks, 0)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
