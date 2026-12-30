/**
 * Stage 10: deterministic adaptive optimization controller.
 *
 * The controller is deliberately local: no LLM calls, no model/provider changes,
 * and no direct host mutations. It selects among existing optimization profiles.
 * Missing quality/cost signals are treated as unknown, never as success.
 */
const PROFILES = new Set(['max-savings', 'balanced', 'quality'])
const CONTEXT = Object.freeze({
  'max-savings': 'economy',
  balanced: 'work',
  quality: 'work',
})

export function createAdaptiveState() {
  return { profile: null, contextProfile: null, lastReason: 'not-evaluated',
    consecutiveFailures: 0, rollbackCount: 0, updatedAt: null }
}

export function evaluateAdaptiveController({
  enabled = false,
  configuredProfile = 'auto',
  configuredContextProfile = 'auto',
  task = {},
  signals = {},
  previousState = createAdaptiveState(),
  maxConsecutiveFailures = 2,
} = {}) {
  const prior = previousState && typeof previousState === 'object'
    ? { ...createAdaptiveState(), ...previousState } : createAdaptiveState()
  const manualProfile = configuredProfile === 'manual'
  const manualContext = configuredContextProfile === 'manual'
  const baseProfile = manualProfile ? 'manual'
    : configuredProfile === 'auto' ? (task.complexity === 'simple' ? 'max-savings'
      : task.complexity === 'complex' ? 'quality' : 'balanced')
      : PROFILES.has(configuredProfile) ? configuredProfile : 'balanced'
  const baseContext = manualContext ? 'manual'
    : configuredContextProfile === 'auto' ? (task.complexity === 'simple' ? 'economy' : 'work')
      : ['economy', 'work', 'full'].includes(configuredContextProfile) ? configuredContextProfile : 'work'

  if (!enabled) return {
    ...prior, enabled: false, profile: baseProfile, contextProfile: baseContext,
    reason: 'controller-disabled', rolledBack: false, safe: true, updatedAt: Date.now(),
  }

  const failure = signals.optimizerError === true || signals.qualityRegression === true
  const consecutiveFailures = failure ? prior.consecutiveFailures + 1 : 0
  const mustRollback = prior.rolledBack === true || signals.qualityRegression === true ||
    signals.optimizerError === true || consecutiveFailures >= maxConsecutiveFailures
  // Safety rollback is deliberately pinned to QUALITY. A previous
  // last-known-good savings profile is not a safe fallback after quality loss.
  const rollbackProfile = 'quality'
  let adaptiveProfile = baseProfile
  let adaptiveContext = baseContext
  let decisionReason = 'task-complexity-policy'
  const costPressure = signals.costPressure ?? signals.tariffCostPressure
  if (signals.contextPressure >= 0.85 && (!manualProfile || !manualContext)) {
    if (!manualProfile) adaptiveProfile = 'quality'
    if (!manualContext) adaptiveContext = 'work'
    decisionReason = 'high-context-pressure-quality-guard'
  } else if (!manualProfile && costPressure >= 0.9 && task.complexity !== 'complex') {
    adaptiveProfile = 'max-savings'
    if (!manualContext) adaptiveContext = 'economy'
    decisionReason = 'cost-pressure-savings'
  }
  const profile = mustRollback ? rollbackProfile : adaptiveProfile
  const contextProfile = mustRollback ? 'work' : adaptiveContext
  const state = {
    ...prior, enabled: true, profile, contextProfile,
    lastKnownGoodProfile: prior.lastKnownGoodProfile ?? (mustRollback ? rollbackProfile : profile),
    consecutiveFailures, rollbackCount: prior.rollbackCount + (mustRollback && !prior.rolledBack ? 1 : 0),
    lastReason: mustRollback
      ? (signals.qualityRegression ? 'quality-regression-rollback'
        : signals.optimizerError ? 'optimizer-error-rollback' : 'repeated-failure-rollback')
      : decisionReason,
    rolledBack: mustRollback,
    reason: mustRollback ? 'safety-rollback' : 'adaptive-policy',
    safe: true, updatedAt: Date.now(),
  }
  return state
}

export function summarizeAdaptiveState(state = {}) {
  return {
    enabled: state.enabled === true,
    profile: state.profile ?? 'balanced',
    contextProfile: state.contextProfile ?? 'work',
    reason: state.lastReason ?? 'not-evaluated',
    rolledBack: state.rolledBack === true,
    rollbackCount: Number.isInteger(state.rollbackCount) ? state.rollbackCount : 0,
    consecutiveFailures: Number.isInteger(state.consecutiveFailures) ? state.consecutiveFailures : 0,
    updatedAt: Number.isFinite(state.updatedAt) ? state.updatedAt : null,
  }
}
