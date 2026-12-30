/**
 * Stage 11: evidence-preserving telemetry and quality feedback primitives.
 *
 * Only provider-reported usage and explicit quality observations are accepted.
 * Missing values remain null; estimates never masquerade as measurements.
 */
const finite = value => Number.isFinite(value) && value >= 0 ? value : null
const QUALITY_SCALE = 5

export function buildTelemetrySnapshot({ records = [], context = {}, observedAt = Date.now() } = {}) {
  const valid = Array.isArray(records) ? records.filter(row => row && row.source === 'provider') : []
  const sum = key => valid.reduce((total, row) => total + (finite(row[key]) ?? 0), 0)
  const costRows = valid.filter(row => finite(row.costCny) !== null)
  const inputTokens = sum('inputTokens')
  const cacheReadTokens = sum('cacheReadTokens')
  const ctxUsed = finite(context.usedTokens)
  const ctxWindow = finite(context.windowTokens)
  const pressure = ctxUsed !== null && ctxWindow > 0 ? Math.min(1, ctxUsed / ctxWindow) : null
  return {
    observedAt: finite(observedAt) ?? Date.now(),
    source: 'provider-usage',
    calls: valid.length,
    inputTokens, outputTokens: sum('outputTokens'),
    reasoningTokens: sum('reasoningTokens'),
    cacheReadTokens: sum('cacheReadTokens'),
    cacheWriteTokens: sum('cacheWriteTokens'),
    costCny: costRows.length ? costRows.reduce((n, row) => n + row.costCny, 0) : null,
    costCoverage: valid.length ? costRows.length / valid.length : 0,
    cacheHitRatio: inputTokens + cacheReadTokens > 0 ? cacheReadTokens / (inputTokens + cacheReadTokens) : null,
    contextUsedTokens: ctxUsed,
    contextWindowTokens: ctxWindow,
    contextPressure: pressure,
  }
}

/** Build controller telemetry from the currently open DSH turn and tokenMeter.
 * Token counts come from provider usage; cost is explicitly tariff-priced locally.
 */
export function buildTurnTelemetrySnapshot({ turn = null, context = {}, observedAt = Date.now() } = {}) {
  const usage = turn?.usage
  const records = usage && Number.isFinite(usage.calls) && usage.calls > 0 ? [{
    source: 'provider',
    inputTokens: usage.inputTokens, outputTokens: usage.outputTokens,
    reasoningTokens: usage.reasoningTokens, cacheReadTokens: usage.cacheReadTokens,
    cacheWriteTokens: usage.cacheWriteTokens,
    costCny: finite(usage.costCny),
  }] : []
  const snapshot = buildTelemetrySnapshot({ records, context, observedAt })
  snapshot.costBasis = records.length ? 'provider-usage-priced-by-configured-tariff' : 'unavailable'
  snapshot.turn = Number.isSafeInteger(turn?.turn) ? turn.turn : null
  return snapshot
}

/** Cost pressure is available only when both measured cost and a real limit exist. */
export function deriveFeedbackSignals({ telemetry = {}, costLimitCny = null, quality = null, optimizerError = false } = {}) {
  const measuredCost = finite(telemetry.costCny)
  const tariffPriced = telemetry.costBasis === 'provider-usage-priced-by-configured-tariff'
  // Provider-billed cost pressure remains unavailable for tariff-priced usage.
  // A separate estimate may be used only for local adaptive policy decisions.
  const cost = tariffPriced ? null : measuredCost
  const limit = finite(costLimitCny)
  const qualityRegression = quality?.regression === true && quality?.verified === true
  return {
    contextPressure: finite(telemetry.contextPressure),
    costPressure: cost !== null && limit > 0 ? Math.min(1, cost / limit) : null,
    tariffCostPressure: measuredCost !== null && limit > 0 ? Math.min(1, measuredCost / limit) : null,
    qualityRegression,
    optimizerError: optimizerError === true,
    evidence: {
      cost: cost !== null && limit > 0 ? 'provider-reported' : telemetry.costBasis ?? 'unavailable',
      tariffCost: measuredCost !== null && limit > 0 ? 'provider-usage-priced-by-configured-tariff' : 'unavailable',
      context: finite(telemetry.contextPressure) !== null ? 'measured' : 'unavailable',
      quality: qualityRegression ? 'explicit-verified-regression' : 'unavailable',
    },
  }
}

/** A quality regression requires explicit, verified scores on the same scale. */
export function compareQualityObservations({ baseline, optimized, minimumScore = 1, allowedDrop = 0.5 } = {}) {
  const valid = row => row?.verified === true && row?.scale === QUALITY_SCALE &&
    Number.isFinite(row.score) && row.score >= minimumScore && row.score <= QUALITY_SCALE
  if (!valid(baseline) || !valid(optimized)) {
    return { comparable: false, verified: false, regression: false, baselineScore: null, optimizedScore: null, drop: null, reason: 'verified-quality-data-unavailable' }
  }
  const drop = baseline.score - optimized.score
  return {
    comparable: true, verified: true, regression: drop > allowedDrop,
    baselineScore: baseline.score, optimizedScore: optimized.score,
    drop, reason: drop > allowedDrop ? 'verified-quality-regression' : 'quality-within-tolerance',
  }
}

/**
 * Convert a matched A/B benchmark pair into explicitly human-confirmed quality
 * feedback. This is not an automated evaluator: both cohorts must have complete
 * user-entered scores and verified identical model sets.
 */
export function qualityFeedbackFromBenchmarkPair(pair, { allowedDrop = 0.5 } = {}) {
  if (!pair || pair.sameModels !== true || pair.baseline?.qualityCoverage !== 1 || pair.optimized?.qualityCoverage !== 1) {
    return { ...compareQualityObservations({}), source: 'unavailable' }
  }
  const comparison = compareQualityObservations({
    baseline: { score: pair.baseline.qualityScore, scale: QUALITY_SCALE, verified: true },
    optimized: { score: pair.optimized.qualityScore, scale: QUALITY_SCALE, verified: true },
    allowedDrop,
  })
  return { ...comparison, source: 'explicit-user-rated-benchmark' }
}

/** Keep an append-only, bounded decision trail; never persist task prompt text. */
export function appendControllerDecision(history = [], { sessionId, state, telemetry = null, at = Date.now() } = {}, limit = 500) {
  const safeSession = typeof sessionId === 'string' && sessionId.length <= 256 ? sessionId : null
  const row = {
    at: finite(at) ?? Date.now(),
    sessionId: safeSession,
    profile: ['max-savings', 'balanced', 'quality'].includes(state?.profile) ? state.profile : 'quality',
    contextProfile: ['economy', 'work', 'full'].includes(state?.contextProfile) ? state.contextProfile : 'work',
    reason: typeof state?.lastReason === 'string' ? state.lastReason.slice(0, 100) : 'unknown',
    rolledBack: state?.rolledBack === true,
    telemetry: telemetry && typeof telemetry === 'object' ? {
      calls: Number.isInteger(telemetry.calls) ? telemetry.calls : 0,
      costCny: finite(telemetry.costCny),
      contextPressure: finite(telemetry.contextPressure),
      costCoverage: finite(telemetry.costCoverage),
      costBasis: typeof telemetry.costBasis === 'string' ? telemetry.costBasis.slice(0, 80) : 'unknown',
      contextUsedTokens: finite(telemetry.contextUsedTokens),
      contextWindowTokens: finite(telemetry.contextWindowTokens),
    } : null,
  }
  return [...(Array.isArray(history) ? history : []), row].slice(-Math.max(1, Math.min(5000, limit)))
}
