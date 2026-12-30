/**
 * Automatic SmartECO mode selection from observed local-chat history.
 *
 * Only the eight listed controls are selected here. Numeric thresholds are
 * derived separately by computeSmartThresholds; notifications, SecContext and
 * unrelated settings never enter this decision.
 */

export const SMART_AUTO_MODE_FIELDS = Object.freeze([
  'handoffHeavyRun', 'handoffChecks', 'subagentPeakPolicy', 'loopPolicy',
  'readRequireRange', 'toolOutputMode', 'tokenLimitsEnabled', 'budgetMode',
])

export const AUTO_MODE_THRESHOLDS = Object.freeze({
  maxToolOutputChars: 20_000,
  maxToolOutputLines: 400,
  repeatStreak: 3,
  turnTokens: 250_000,
  sessionTokens: 2_000_000,
})

function finiteNonNegative(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : 0
}

/** Normalize the evidence gathered by a history scan into a stable shape. */
export function normalizeAutoModeSignals(signals = {}) {
  const source = signals !== null && typeof signals === 'object' ? signals : {}
  return {
    heavyCommands: finiteNonNegative(source.heavyCommands),
    checkCommands: finiteNonNegative(source.checkCommands),
    repeatMaxStreak: finiteNonNegative(source.repeatMaxStreak),
    largeReadWithoutRange: finiteNonNegative(source.largeReadWithoutRange),
    maxToolOutputChars: finiteNonNegative(source.maxToolOutputChars),
    maxToolOutputLines: finiteNonNegative(source.maxToolOutputLines),
    maxTurnCostCny: finiteNonNegative(source.maxTurnCostCny),
    maxSessionCostCny: finiteNonNegative(source.maxSessionCostCny),
    maxTurnTokens: finiteNonNegative(source.maxTurnTokens),
    maxSessionTokens: finiteNonNegative(source.maxSessionTokens),
  }
}

/**
 * Turn observed signals into the eight SmartECO automatic-mode choices.
 *
 * - heavy build/render and check commands in history enable manual launchers;
 * - automatic SmartECO always blocks subagents at peak;
 * - a 3+ repeated tool-call streak enables loop blocking;
 * - large reads without offset/limit enable required read ranges;
 * - observed output over 20k chars or 400 lines enables output trimming;
 * - raw token usage at the auto limits enables token limits;
 * - any positive spend history enables hard budget stops.
 */
export function deriveSmartAutoModes(signals = {}) {
  const evidence = normalizeAutoModeSignals(signals)
  const modes = {
    handoffHeavyRun: evidence.heavyCommands > 0,
    handoffChecks: evidence.checkCommands > 0,
    // Peak subagents are forbidden whenever automatic SmartECO is active;
    // this is a directive, not a history-derived toggle.
    subagentPeakPolicy: 'deny',
    loopPolicy: evidence.repeatMaxStreak >= AUTO_MODE_THRESHOLDS.repeatStreak ? 'deny' : 'off',
    readRequireRange: evidence.largeReadWithoutRange > 0,
    toolOutputMode: evidence.maxToolOutputChars > AUTO_MODE_THRESHOLDS.maxToolOutputChars
      || evidence.maxToolOutputLines > AUTO_MODE_THRESHOLDS.maxToolOutputLines ? 'trim' : 'warn',
    tokenLimitsEnabled: evidence.maxTurnTokens >= AUTO_MODE_THRESHOLDS.turnTokens
      || evidence.maxSessionTokens >= AUTO_MODE_THRESHOLDS.sessionTokens,
    budgetMode: evidence.maxTurnCostCny > 0 || evidence.maxSessionCostCny > 0 ? 'stop' : 'off',
  }
  return {
    modes,
    evidence,
    directives: { subagentPeakPolicy: 'deny' },
  }
}
