import test from 'node:test'
import assert from 'node:assert/strict'
import {
  appendControllerDecision, buildTelemetrySnapshot, buildTurnTelemetrySnapshot, compareQualityObservations, deriveFeedbackSignals, qualityFeedbackFromBenchmarkPair,
} from '../telemetry-feedback.js'

test('telemetry aggregates provider usage only and keeps unavailable context unknown', () => {
  const snapshot = buildTelemetrySnapshot({ records: [
    { source: 'provider', inputTokens: 100, outputTokens: 20, cacheReadTokens: 40, costCny: 0.2 },
    { source: 'estimate', inputTokens: 9999, costCny: 99 },
  ] })
  assert.equal(snapshot.calls, 1)
  assert.equal(snapshot.inputTokens, 100)
  assert.equal(snapshot.costCny, 0.2)
  assert.equal(snapshot.contextPressure, null)
})

test('context pressure and cost pressure require actual denominator data', () => {
  const telemetry = buildTelemetrySnapshot({
    records: [{ source: 'provider', inputTokens: 100, costCny: 0.4 }],
    context: { usedTokens: 80, windowTokens: 100 },
  })
  const signals = deriveFeedbackSignals({ telemetry, costLimitCny: 1 })
  assert.equal(signals.contextPressure, 0.8)
  assert.equal(signals.costPressure, 0.4)
  assert.equal(signals.qualityRegression, false)
  assert.equal(deriveFeedbackSignals({ telemetry }).costPressure, null)
})

test('quality regression is emitted only from verified same-scale observations', () => {
  const comparison = compareQualityObservations({
    baseline: { score: 4.5, scale: 5, verified: true },
    optimized: { score: 3.5, scale: 5, verified: true },
  })
  assert.equal(comparison.regression, true)
  assert.equal(deriveFeedbackSignals({ quality: comparison }).qualityRegression, true)
  assert.equal(compareQualityObservations({ baseline: { score: 5 }, optimized: { score: 1 } }).comparable, false)
})

test('controller decision history is bounded and excludes prompt text', () => {
  const history = appendControllerDecision([], {
    sessionId: 'session-1',
    state: { profile: 'quality', contextProfile: 'work', lastReason: 'quality-regression-rollback', rolledBack: true },
    telemetry: { calls: 2, costCny: 0.3, contextPressure: 0.7, costCoverage: 1 },
  })
  assert.equal(history.length, 1)
  assert.equal(history[0].rolledBack, true)
  assert.equal(Object.hasOwn(history[0], 'prompt'), false)
})


test('active-turn telemetry uses provider usage and labels tariff-priced cost', () => {
  const snapshot = buildTurnTelemetrySnapshot({
    turn: { turn: 7, usage: { calls: 2, inputTokens: 120, outputTokens: 30, reasoningTokens: 10, cacheReadTokens: 20, cacheWriteTokens: 5, costCny: 0.42 } },
    context: { usedTokens: 7000, windowTokens: 10000 },
  })
  assert.equal(snapshot.turn, 7)
  assert.equal(snapshot.calls, 1)
  assert.equal(snapshot.inputTokens, 120)
  assert.equal(snapshot.costCny, 0.42)
  assert.equal(snapshot.costBasis, 'provider-usage-priced-by-configured-tariff')
  assert.equal(snapshot.contextPressure, 0.7)
})

test('active-turn telemetry leaves missing usage and context unknown', () => {
  const snapshot = buildTurnTelemetrySnapshot({ turn: null, context: {} })
  assert.equal(snapshot.calls, 0)
  assert.equal(snapshot.costCny, null)
  assert.equal(snapshot.contextPressure, null)
  assert.equal(snapshot.costBasis, 'unavailable')
})


test('tariff-priced usage is not promoted to provider-billed cost pressure', () => {
  const telemetry = buildTurnTelemetrySnapshot({
    turn: { turn: 8, usage: { calls: 1, inputTokens: 100, costCny: 0.9 } },
    context: { usedTokens: 100, windowTokens: 1000 },
  })
  const signals = deriveFeedbackSignals({ telemetry, costLimitCny: 1 })
  assert.equal(signals.costPressure, null)
  assert.equal(signals.tariffCostPressure, 0.9)
  assert.equal(signals.evidence.cost, 'provider-usage-priced-by-configured-tariff')
  assert.equal(signals.evidence.tariffCost, 'provider-usage-priced-by-configured-tariff')
  assert.equal(signals.contextPressure, 0.1)
})


test('benchmark quality feedback requires matched models and complete explicit human scores', () => {
  const pair = {
    sameModels: true,
    baseline: { qualityCoverage: 1, qualityScore: 4.5 },
    optimized: { qualityCoverage: 1, qualityScore: 3.5 },
  }
  const feedback = qualityFeedbackFromBenchmarkPair(pair)
  assert.equal(feedback.regression, true)
  assert.equal(feedback.source, 'explicit-user-rated-benchmark')
  assert.equal(qualityFeedbackFromBenchmarkPair({ ...pair, sameModels: false }).regression, false)
  assert.equal(qualityFeedbackFromBenchmarkPair({ ...pair, optimized: { qualityCoverage: 0.5, qualityScore: 1 } }).comparable, false)
})
