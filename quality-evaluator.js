/**
 * Stage 14: independent quality-evaluator adapter contract.
 *
 * No evaluator is bundled or invoked by default. A host integration may supply
 * an adapter. Trust comes only from the locally configured allow-list, never
 * from a `verified` flag returned by the adapter itself. Raw task content and
 * evaluator rationale are not retained in the normalized evidence record.
 */
const SCORE_MIN = 1
const SCORE_MAX = 5
const safeText = (value, max = 120) => typeof value === 'string' && value.trim()
  ? value.trim().slice(0, max) : null

export function createQualityEvaluatorAdapter({ id, rubricVersion, evaluate } = {}) {
  const evaluatorId = safeText(id, 100)
  const rubric = safeText(rubricVersion, 100)
  if (!evaluatorId || !rubric || typeof evaluate !== 'function') {
    throw new TypeError('quality evaluator requires id, rubricVersion, and evaluate()')
  }
  return Object.freeze({ id: evaluatorId, rubricVersion: rubric, evaluate })
}

export function getQualityEvaluatorStatus(adapter, { trustedEvaluatorIds = [] } = {}) {
  const valid = adapter && typeof adapter.id === 'string' && typeof adapter.rubricVersion === 'string' && typeof adapter.evaluate === 'function'
  if (!valid) return { verified: false, source: 'unavailable', evaluatorId: null, rubricVersion: null }
  const trusted = Array.isArray(trustedEvaluatorIds) && trustedEvaluatorIds.includes(adapter.id)
  return {
    verified: trusted,
    source: trusted ? 'trusted-adapter' : 'unverified',
    evaluatorId: safeText(adapter.id, 100),
    rubricVersion: safeText(adapter.rubricVersion, 100),
  }
}

/**
 * Evaluate a caller-provided structured result. The adapter is responsible for
 * its own independent assessment; this boundary validates and labels evidence.
 * `input` should be a structured result, not a raw conversation transcript.
 */
export async function evaluateQuality(adapter, input, { trustedEvaluatorIds = [], taskKey = null } = {}) {
  const status = getQualityEvaluatorStatus(adapter, { trustedEvaluatorIds })
  if (status.source === 'unavailable') {
    return { available: false, verified: false, reason: 'quality-evaluator-unavailable' }
  }
  let raw
  try {
    raw = await adapter.evaluate(input)
  } catch {
    return { available: false, verified: false, reason: 'quality-evaluator-error', evaluatorId: status.evaluatorId, rubricVersion: status.rubricVersion }
  }
  const score = raw?.score
  if (!Number.isFinite(score) || score < SCORE_MIN || score > SCORE_MAX) {
    return { available: false, verified: false, reason: 'invalid-quality-score', evaluatorId: status.evaluatorId, rubricVersion: status.rubricVersion }
  }
  return {
    available: true,
    verified: status.verified,
    source: status.source,
    evaluatorId: status.evaluatorId,
    rubricVersion: status.rubricVersion,
    score,
    scale: SCORE_MAX,
    taskKey: safeText(taskKey, 160),
    evaluatedAt: Date.now(),
    // Deliberately omit adapter rationale and raw input from persisted evidence.
  }
}
