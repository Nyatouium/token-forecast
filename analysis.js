/** Stage 9: conservative repeated-run benchmark analysis. Descriptive only; no causal claims. */
const finite = value => Number.isFinite(value)
const median = values => {
  const sorted = values.filter(finite).slice().sort((a, b) => a - b)
  if (!sorted.length) return null
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
const sampleCost = sample => {
  const usage = sample?.usage
  if (!usage || usage.costCoverage !== 1 || !finite(usage.knownCostCny)) return null
  if (!finite(sample.subagentCostCny) || !finite(sample.compactionCostCny)) return null
  return usage.knownCostCny + sample.subagentCostCny + sample.compactionCostCny
}
const models = rows => [...new Set(rows.flatMap(row => Array.isArray(row.modelIds) ? row.modelIds : []))].sort()

export function analyzeBenchmarkEvidence(samples = [], { minSamplesPerVariant = 3, maxQualityRegression = 0 } = {}) {
  if (!Array.isArray(samples)) throw new TypeError('samples must be an array')
  if (!Number.isInteger(minSamplesPerVariant) || minSamplesPerVariant < 2) throw new RangeError('minSamplesPerVariant must be an integer >= 2')
  if (!finite(maxQualityRegression) || maxQualityRegression < 0) throw new RangeError('maxQualityRegression must be a non-negative number')
  const groups = new Map()
  for (const sample of samples) {
    if (!sample || typeof sample.taskKey !== 'string' || !['baseline', 'optimized'].includes(sample.variant)) continue
    const group = groups.get(sample.taskKey) ?? { baseline: [], optimized: [] }
    group[sample.variant].push(sample)
    groups.set(sample.taskKey, group)
  }
  const tasks = []
  for (const [taskKey, group] of groups) {
    if (!group.baseline.length || !group.optimized.length) continue
    const baseModels = models(group.baseline), optModels = models(group.optimized)
    const sameModels = group.baseline.every(row => row.modelCoverage === true) && group.optimized.every(row => row.modelCoverage === true) && baseModels.length > 0 && JSON.stringify(baseModels) === JSON.stringify(optModels)
    const baseCosts = group.baseline.map(sampleCost), optCosts = group.optimized.map(sampleCost)
    const fullCostCoverage = baseCosts.every(finite) && optCosts.every(finite)
    const baseQuality = group.baseline.map(row => row.qualityScore)
    const optQuality = group.optimized.map(row => row.qualityScore)
    const qualityComplete = baseQuality.every(finite) && optQuality.every(finite)
    const qualityDelta = qualityComplete ? median(optQuality) - median(baseQuality) : null
    const enoughRuns = group.baseline.length >= minSamplesPerVariant && group.optimized.length >= minSamplesPerVariant
    const qualityPreserved = qualityComplete && qualityDelta >= -maxQualityRegression
    const baseMedianCost = fullCostCoverage ? median(baseCosts) : null
    const optMedianCost = fullCostCoverage ? median(optCosts) : null
    const rawMedianCostSavingPercent = fullCostCoverage && baseMedianCost > 0 ? (baseMedianCost - optMedianCost) / baseMedianCost * 100 : null
    const medianCostSavingPercent = finite(rawMedianCostSavingPercent) ? Math.round(rawMedianCostSavingPercent * 100) / 100 : null
    const eligible = enoughRuns && sameModels && fullCostCoverage && qualityPreserved && finite(medianCostSavingPercent)
    tasks.push({ taskKey, baselineRuns: group.baseline.length, optimizedRuns: group.optimized.length, enoughRuns, sameModels, fullCostCoverage, qualityComplete, qualityDelta, qualityPreserved, baselineMedianFullCostCny: baseMedianCost, optimizedMedianFullCostCny: optMedianCost, medianFullCostSavingPercent: medianCostSavingPercent, eligible, reasons: [!enoughRuns && 'insufficient-repeated-runs', !sameModels && 'model-identity-missing-or-mismatched', !fullCostCoverage && 'incomplete-full-task-cost', !qualityComplete && 'quality-scores-incomplete', qualityComplete && !qualityPreserved && 'quality-regression'].filter(Boolean) })
  }
  const eligibleTasks = tasks.filter(task => task.eligible)
  return {
    generatedAt: Date.now(), method: 'per-task median of repeated runs; descriptive, not causal',
    minSamplesPerVariant, maxQualityRegression, matchedTaskCount: tasks.length,
    eligibleTaskCount: eligibleTasks.length,
    medianOfEligibleTaskSavingsPercent: median(eligibleTasks.map(task => task.medianFullCostSavingPercent)),
    measuredSavingsClaimAllowed: eligibleTasks.length > 0,
    tasks,
    caveat: 'Results describe the supplied samples only. They do not prove causality, generalize across tasks, or verify live DSH runtime.'
  }
}
