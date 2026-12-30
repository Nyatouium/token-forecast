import { randomUUID } from 'node:crypto'

/**
 * Stage 3: usage-grounded cache and benchmark accounting.
 *
 * This module never fabricates provider usage. It accepts actual usage records
 * only; heuristic estimates must be stored separately and marked as estimates.
 */
const finiteNonNegative = value => Number.isFinite(value) && value >= 0 ? value : 0

export function normalizeUsageRecord(record = {}) {
  const inputTokens = finiteNonNegative(record.inputTokens ?? record.promptTokens)
  const outputTokens = finiteNonNegative(record.outputTokens ?? record.completionTokens)
  const cacheReadTokens = finiteNonNegative(record.cacheReadTokens ?? record.cachedInputTokens)
  const cacheWriteTokens = finiteNonNegative(record.cacheWriteTokens)
  const reasoningTokens = finiteNonNegative(record.reasoningTokens)
  return {
    inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens, reasoningTokens,
    totalTokens: inputTokens + outputTokens,
    source: record.source === 'provider' ? 'provider' : 'unknown',
    model: typeof record.model === 'string' ? record.model : null,
    costCny: Number.isFinite(record.costCny) && record.costCny >= 0 ? record.costCny : null,
    timestamp: Number.isFinite(record.timestamp) ? record.timestamp : null,
  }
}

export function summarizeUsage(records = []) {
  const normalized = records.map(normalizeUsageRecord)
  const sum = key => normalized.reduce((total, item) => total + item[key], 0)
  const inputTokens = sum('inputTokens')
  const cacheReadTokens = sum('cacheReadTokens')
  const cacheWriteTokens = sum('cacheWriteTokens')
  const cacheEligible = inputTokens + cacheReadTokens
  const providerRecords = normalized.filter(item => item.source === 'provider')
  const costs = normalized.filter(item => item.costCny !== null)
  return {
    calls: normalized.length,
    providerUsageCalls: providerRecords.length,
    inputTokens, outputTokens: sum('outputTokens'),
    cacheReadTokens, cacheWriteTokens, reasoningTokens: sum('reasoningTokens'),
    cacheHitRatio: cacheEligible > 0 ? cacheReadTokens / cacheEligible : null,
    knownCostCny: costs.reduce((total, item) => total + item.costCny, 0),
    costCoverage: normalized.length ? costs.length / normalized.length : 0,
    usageCoverage: normalized.length ? providerRecords.length / normalized.length : 0,
    evidence: providerRecords.length === normalized.length && normalized.length ? 'provider-usage' : 'partial-or-unverified',
  }
}

/**
 * Compare two measured cohorts. This is observational comparison, not causal
 * proof unless callers supply matched tasks and a control/optimized label.
 */
export function compareBenchmark({ baseline = [], optimized = [], matched = false } = {}) {
  const base = summarizeUsage(baseline)
  const opt = summarizeUsage(optimized)
  const delta = (a, b) => a > 0 ? Math.round(((a - b) / a * 100) * 100) / 100 : null
  const costComparable = base.costCoverage === 1 && opt.costCoverage === 1 && baseline.length && optimized.length
  const usageComparable = base.usageCoverage === 1 && opt.usageCoverage === 1
  return {
    baseline: base, optimized: opt,
    inputTokenChangePercent: delta(base.inputTokens, opt.inputTokens),
    totalTokenChangePercent: delta(base.inputTokens + base.outputTokens, opt.inputTokens + opt.outputTokens),
    costChangePercent: costComparable ? delta(base.knownCostCny, opt.knownCostCny) : null,
    matched,
    conclusion: !matched ? 'observational-only' :
      costComparable ? 'matched-measured-cost' :
      usageComparable ? 'matched-provider-usage-cost-unavailable' : 'insufficient-provider-data',
  }
}

/** Cache ratio from provider-reported fields only; null means unavailable. */
export function cacheMetrics(usageRecords = []) {
  const summary = summarizeUsage(usageRecords)
  return {
    cacheReadTokens: summary.cacheReadTokens,
    cacheWriteTokens: summary.cacheWriteTokens,
    inputTokens: summary.inputTokens,
    hitRatio: summary.cacheHitRatio,
    verified: summary.usageCoverage === 1 && summary.calls > 0,
  }
}

/**
 * Pick a reasoning effort only from an actual model catalog entry.
 * Returns null if the catalog shape is unknown or the requested id is absent.
 */
export function resolveSupportedReasoningEffort(catalogEntry, preferredIds = []) {
  if (!catalogEntry || typeof catalogEntry !== 'object') return null
  const raw = catalogEntry.reasoningEfforts ?? catalogEntry.reasoning ?? catalogEntry.efforts
  if (!Array.isArray(raw)) return null
  const ids = raw.map(item => typeof item === 'string' ? item : item?.id).filter(id => typeof id === 'string')
  for (const id of preferredIds) if (ids.includes(id)) return id
  return null
}


/**
 * Convert analyzed DSH turn records into measured usage rows.
 * analyzeSession() only adds billed provider TokenUsage to turn.usage; rows
 * without usage are omitted instead of being represented as zero-cost calls.
 */
export function usageRecordsFromTurns(turns = []) {
  if (!Array.isArray(turns)) return []
  const rows = []
  for (const turn of turns) {
    const usage = turn?.usage
    if (!usage || typeof usage !== 'object') continue
    const hasUsage = ['inputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens', 'costCny']
      .some(key => Number.isFinite(usage[key]) && usage[key] > 0)
    if (!hasUsage) continue
    rows.push(normalizeUsageRecord({
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cacheReadTokens: usage.cacheReadTokens,
      cacheWriteTokens: usage.cacheWriteTokens,
      reasoningTokens: usage.reasoningTokens,
      costCny: usage.costCny,
      model: turn.modelId,
      timestamp: turn.endTime ?? turn.startTime ?? null,
      source: 'provider',
    }))
  }
  return rows
}

/**
 * Stage 5 benchmark primitives. A task key is an explicit user-provided match
 * identity; task text is never inferred and no model call is made here.
 */
export function createBenchmarkSample({ sessionId, taskKey, variant, records = [], metrics = {}, createdAt = Date.now() } = {}) {
  if (typeof sessionId !== 'string' || !sessionId.trim()) throw new TypeError('sessionId is required')
  if (typeof taskKey !== 'string' || !taskKey.trim() || taskKey.trim().length > 160) throw new TypeError('taskKey must be 1..160 characters')
  if (!['baseline', 'optimized'].includes(variant)) throw new TypeError('variant must be baseline or optimized')
  if (!Array.isArray(records)) throw new TypeError('records must be an array')
  if (metrics.qualityScore !== undefined && metrics.qualityScore !== null &&
      (!Number.isFinite(metrics.qualityScore) || metrics.qualityScore < 1 || metrics.qualityScore > 5)) {
    throw new TypeError('qualityScore must be between 1 and 5')
  }
  const independent = metrics.independentQualityEvaluation
  if (independent?.available === true && (!Number.isFinite(independent.score) || independent.score < 1 || independent.score > 5 ||
      typeof independent.evaluatorId !== 'string' || !independent.evaluatorId ||
      typeof independent.rubricVersion !== 'string' || !independent.rubricVersion)) {
    throw new TypeError('independent quality evaluation requires a valid score, evaluatorId, and rubricVersion')
  }
  const usage = summarizeUsage(records)
  const nonNegative = value => Number.isFinite(value) && value >= 0 ? value : null
  const modelIds = [...new Set(records.map(record => record?.model).filter(model => typeof model === 'string' && model.trim()).map(model => model.trim()))].sort()
  return {
    id: `${createdAt}-${randomUUID()}`,
    sessionId: sessionId.trim(),
    taskKey: taskKey.trim(),
    variant,
    createdAt: nonNegative(createdAt) ?? Date.now(),
    usage,
    modelIds,
    modelCoverage: records.length ? modelIds.length > 0 && records.every(record => typeof record?.model === 'string' && record.model.trim()) : false,
    toolCalls: nonNegative(metrics.toolCalls),
    subagentCostCny: nonNegative(metrics.subagentCostCny),
    compactionCostCny: nonNegative(metrics.compactionCostCny),
    durationMs: nonNegative(metrics.durationMs),
    qualityScore: nonNegative(metrics.qualityScore),
    qualityScale: metrics.qualityScore == null ? null : 5,
    independentQualityScore: independent?.available === true ? independent.score : null,
    independentQualityScale: independent?.available === true ? 5 : null,
    independentQualityVerified: independent?.available === true && independent.verified === true,
    independentQualityEvaluatorId: independent?.available === true ? independent.evaluatorId : null,
    independentQualityRubricVersion: independent?.available === true ? independent.rubricVersion : null,
  }
}

/** Compare only task keys present on both sides; no cross-task averaging. */
export function compareBenchmarkSamples(samples = []) {
  const groups = new Map()
  for (const sample of samples) {
    if (!sample || typeof sample.taskKey !== 'string' || !['baseline', 'optimized'].includes(sample.variant)) continue
    const group = groups.get(sample.taskKey) ?? { baseline: [], optimized: [] }
    group[sample.variant].push(sample)
    groups.set(sample.taskKey, group)
  }
  const pairs = []
  let matchedSamples = 0
  for (const [taskKey, group] of groups) {
    if (!group.baseline.length || !group.optimized.length) continue
    matchedSamples += group.baseline.length + group.optimized.length
    const average = rows => {
      const keys = ['inputTokens', 'outputTokens', 'reasoningTokens', 'cacheReadTokens', 'cacheWriteTokens', 'cacheHitRatio', 'knownCostCny', 'toolCalls', 'subagentCostCny', 'compactionCostCny', 'durationMs', 'qualityScore', 'independentQualityScore']
      const result = {}
      for (const key of keys) {
        const values = rows.map(row => key === 'knownCostCny' ? row.usage?.knownCostCny : key === 'cacheHitRatio' ? row.usage?.cacheHitRatio : key in (row.usage ?? {}) ? row.usage[key] : row[key]).filter(Number.isFinite)
        result[key] = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
      }
      result.costCoverage = rows.length ? rows.filter(row => row.usage?.costCoverage === 1).length / rows.length : 0
      result.subagentCostCoverage = rows.length ? rows.filter(row => Number.isFinite(row.subagentCostCny)).length / rows.length : 0
      result.compactionCostCoverage = rows.length ? rows.filter(row => Number.isFinite(row.compactionCostCny)).length / rows.length : 0
      result.qualityCoverage = rows.length ? rows.filter(row => Number.isFinite(row.qualityScore)).length / rows.length : 0
      result.independentQualityCoverage = rows.length ? rows.filter(row => row.independentQualityVerified === true &&
        Number.isFinite(row.independentQualityScore) && typeof row.independentQualityEvaluatorId === 'string' &&
        typeof row.independentQualityRubricVersion === 'string').length / rows.length : 0
      const evaluatorIds = [...new Set(rows.filter(row => row.independentQualityVerified === true).map(row => row.independentQualityEvaluatorId))]
      const rubricVersions = [...new Set(rows.filter(row => row.independentQualityVerified === true).map(row => row.independentQualityRubricVersion))]
      result.independentQualityEvaluatorId = evaluatorIds.length === 1 ? evaluatorIds[0] : null
      result.independentQualityRubricVersion = rubricVersions.length === 1 ? rubricVersions[0] : null
      result.modelCoverage = rows.length ? rows.filter(row => row.modelCoverage === true && Array.isArray(row.modelIds) && row.modelIds.length > 0).length / rows.length : 0
      result.modelIds = [...new Set(rows.flatMap(row => Array.isArray(row.modelIds) ? row.modelIds : []))].sort()
      return result
    }
    const baseline = average(group.baseline)
    const optimized = average(group.optimized)
    const saving = (a, b) => a > 0 && b !== null ? Math.round((a - b) / a * 10000) / 100 : null
    const sameModels = baseline.modelCoverage === 1 && optimized.modelCoverage === 1 &&
      baseline.modelIds.length > 0 && baseline.modelIds.length === optimized.modelIds.length &&
      baseline.modelIds.every((model, index) => model === optimized.modelIds[index])
    const providerCostComplete = sameModels && baseline.costCoverage === 1 && optimized.costCoverage === 1 &&
      baseline.knownCostCny !== null && optimized.knownCostCny !== null
    const fullCostComplete = providerCostComplete && baseline.subagentCostCoverage === 1 && optimized.subagentCostCoverage === 1 &&
      baseline.compactionCostCoverage === 1 && optimized.compactionCostCoverage === 1 &&
      Number.isFinite(baseline.subagentCostCny) && Number.isFinite(optimized.subagentCostCny) &&
      Number.isFinite(baseline.compactionCostCny) && Number.isFinite(optimized.compactionCostCny)
    const baselineFullCost = fullCostComplete ? baseline.knownCostCny + baseline.subagentCostCny + baseline.compactionCostCny : null
    const optimizedFullCost = fullCostComplete ? optimized.knownCostCny + optimized.subagentCostCny + optimized.compactionCostCny : null
    pairs.push({
      taskKey,
      baseline,
      optimized,
      baselineSampleCount: group.baseline.length,
      optimizedSampleCount: group.optimized.length,
      sameModels,
      inputTokenSavingPercent: sameModels ? saving(baseline.inputTokens, optimized.inputTokens) : null,
      totalTokenSavingPercent: sameModels ? saving((baseline.inputTokens ?? 0) + (baseline.outputTokens ?? 0), (optimized.inputTokens ?? 0) + (optimized.outputTokens ?? 0)) : null,
      cacheHitRatioDelta: sameModels && baseline.cacheHitRatio !== null && optimized.cacheHitRatio !== null ? optimized.cacheHitRatio - baseline.cacheHitRatio : null,
      providerCostSavingPercent: providerCostComplete ? saving(baseline.knownCostCny, optimized.knownCostCny) : null,
      fullCostSavingPercent: fullCostComplete ? saving(baselineFullCost, optimizedFullCost) : null,
      baselineFullCostCny: baselineFullCost,
      optimizedFullCostCny: optimizedFullCost,
      qualityDelta: baseline.qualityScore !== null && optimized.qualityScore !== null ? optimized.qualityScore - baseline.qualityScore : null,
      independentQualityCoverage: baseline.independentQualityCoverage === 1 && optimized.independentQualityCoverage === 1 &&
        baseline.independentQualityEvaluatorId === optimized.independentQualityEvaluatorId &&
        baseline.independentQualityRubricVersion === optimized.independentQualityRubricVersion ? 1 : 0,
      independentQualityEvaluatorId: baseline.independentQualityEvaluatorId === optimized.independentQualityEvaluatorId
        ? baseline.independentQualityEvaluatorId : null,
      independentQualityRubricVersion: baseline.independentQualityRubricVersion === optimized.independentQualityRubricVersion
        ? baseline.independentQualityRubricVersion : null,
      independentQualityDelta: baseline.independentQualityScore !== null && optimized.independentQualityScore !== null &&
        baseline.independentQualityCoverage === 1 && optimized.independentQualityCoverage === 1 &&
        baseline.independentQualityEvaluatorId === optimized.independentQualityEvaluatorId &&
        baseline.independentQualityRubricVersion === optimized.independentQualityRubricVersion
        ? optimized.independentQualityScore - baseline.independentQualityScore : null,
      evidence: !sameModels ? 'model-identity-unverified-or-mismatched' :
        fullCostComplete ? 'matched-full-task-cost' :
        providerCostComplete ? 'matched-provider-cost' : 'matched-usage-cost-incomplete',
    })
  }
  return { matchedTasks: pairs.length, matchedSamples, unmatchedSamples: Math.max(0, samples.length - matchedSamples), pairs }
}
