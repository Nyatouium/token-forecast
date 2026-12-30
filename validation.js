/**
 * Stage 13: conservative production-evidence gate.
 *
 * One matched pair is exploratory evidence, not production validation. A
 * production claim requires repeated same-task cohorts, complete task-cost
 * attribution, non-regressing quality observations, an independently verified
 * evaluator adapter, and a live DSH runtime probe.
 */
export const PRODUCTION_MIN_REPEATS_PER_COHORT = 3

export function buildProductionReadiness({ integration = {}, benchmark = {} } = {}) {
  const checks = []
  const add = (id, status, detail) => checks.push({ id, status, detail })
  const requiredOk = integration.hostStatus === 'connected' && integration.required?.agentLookup === true
  add('host-capabilities', requiredOk ? 'pass' : 'blocked', requiredOk
    ? 'Required agent lookup capability is present.'
    : 'Required DSH agent lookup capability is missing or unavailable.')

  const storageOk = integration.benchmark?.storageStatus === 'loaded'
  add('benchmark-storage', storageOk ? 'pass' : 'warning', storageOk
    ? 'Benchmark storage was loaded or initialized.'
    : 'Benchmark storage is empty or unavailable; verify persistence in the target DSH profile.')

  const usageOk = (integration.telemetry?.providerUsageRows ?? 0) > 0
  add('provider-usage', usageOk ? 'pass' : 'warning', usageOk
    ? 'Provider usage records are present in the inspected session.'
    : 'No provider usage records are present in the inspected session.')

  const pairs = Array.isArray(benchmark.pairs) ? benchmark.pairs : []
  const matched = Number(benchmark.matchedTasks) > 0 && pairs.length > 0
  const repeatedPairs = pairs.filter(pair =>
    Number(pair?.baselineSampleCount) >= PRODUCTION_MIN_REPEATS_PER_COHORT &&
    Number(pair?.optimizedSampleCount) >= PRODUCTION_MIN_REPEATS_PER_COHORT)
  const repeated = repeatedPairs.length > 0
  add('repeated-matched-benchmark', repeated ? 'pass' : 'warning', repeated
    ? `${repeatedPairs.length} matched task(s) have at least ${PRODUCTION_MIN_REPEATS_PER_COHORT} runs in each cohort.`
    : `Production evidence requires at least ${PRODUCTION_MIN_REPEATS_PER_COHORT} baseline and optimized runs for the same task key.`)

  const fullCost = repeated && repeatedPairs.every(pair => Number.isFinite(pair.fullCostSavingPercent))
  add('full-task-cost', fullCost ? 'pass' : 'warning', fullCost
    ? 'Repeated matched pairs have complete provider, subagent, and compaction cost coverage.'
    : 'Full-task cost coverage is incomplete; provider-cost deltas are not net task savings.')

  const humanQuality = repeated && repeatedPairs.every(pair =>
    pair.baseline?.qualityCoverage === 1 && pair.optimized?.qualityCoverage === 1 &&
    Number.isFinite(pair.qualityDelta) && pair.qualityDelta >= 0)
  add('human-quality-feedback', humanQuality ? 'pass' : 'warning', humanQuality
    ? 'Every repeated matched pair has complete explicit human ratings with no measured regression.'
    : 'Complete non-regressing human quality ratings are not available for every repeated matched pair.')

  const evaluator = integration.qualityEvaluator ?? {}
  const independentEvaluatorIdentity = evaluator.verified === true &&
    evaluator.source === 'trusted-adapter' && typeof evaluator.evaluatorId === 'string' &&
    evaluator.evaluatorId.length > 0 && typeof evaluator.rubricVersion === 'string' &&
    evaluator.rubricVersion.length > 0
  const independentEvaluator = independentEvaluatorIdentity && repeated && repeatedPairs.every(pair =>
    pair.independentQualityCoverage === 1 &&
    pair.independentQualityEvaluatorId === evaluator.evaluatorId &&
    pair.independentQualityRubricVersion === evaluator.rubricVersion &&
    Number.isFinite(pair.independentQualityDelta) && pair.independentQualityDelta >= 0)
  add('independent-quality-evaluator', independentEvaluator ? 'pass' : 'not-verified', independentEvaluator
    ? `Trusted quality evaluator ${evaluator.evaluatorId} (${evaluator.rubricVersion}) supplied complete non-regressing scores for every repeated matched pair.`
    : 'Trusted evaluator identity and complete per-pair evaluator scores are both required; human ratings alone are not an automated correctness evaluation.')

  const liveVerified = integration.liveDshVerified === true
  add('live-dsh-runtime', liveVerified ? 'pass' : 'not-verified', liveVerified
    ? 'Live DSH runtime verification was explicitly reported.'
    : 'Live DSH end-to-end behavior has not been verified by this report.')

  const blocked = checks.some(item => item.status === 'blocked')
  const allEvidence = requiredOk && storageOk && usageOk && repeated && fullCost && humanQuality && independentEvaluator && liveVerified
  const status = blocked ? 'blocked' : allEvidence ? 'production-evidence-available' : 'host-validation-required'
  return {
    generatedAt: Date.now(),
    status,
    productionValidated: status === 'production-evidence-available',
    measuredSavingsAvailable: fullCost && humanQuality && repeated,
    productionClaimAvailable: status === 'production-evidence-available',
    minimumRepeatsPerCohort: PRODUCTION_MIN_REPEATS_PER_COHORT,
    checks,
    summary: status === 'blocked'
      ? 'Required host capabilities are missing.'
      : status === 'production-evidence-available'
        ? 'Repeated live-runtime, full-task-cost, and independently evaluated quality evidence is available; review the underlying benchmark pairs.'
        : 'Exploratory measurements may be available, but the complete production evidence gate has not passed.',
  }
}
