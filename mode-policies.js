/**
 * Built-in SmartECO policies.
 *
 * Automatic policies own the whole control surface: budgets, context and
 * output limits, repeated-call rules, subagent limits, handoff rules and their
 * launcher/extra patterns. Notification switches (warnIncrease, warnExceed,
 * warnPeak, notifyEachRequest, notifyContextPressure, notifySubagentPeak,
 * notifyTurnBudget, notifySessionBudget, notifyLoop) and SecContext toggles
 * are deliberately NOT part of any preset. Only the explicit `manual` policy
 * preserves user-entered control values.
 */

export const SMART_POLICY_IDS = Object.freeze(['auto', 'max-savings', 'balanced', 'quality', 'manual'])

/** Numeric fields owned by automatic SmartECO policies. */
export const SMART_NUMERIC_FIELDS = Object.freeze([
  'increaseThresholdCny',
  'turnWarnCny', 'turnStopCny', 'sessionWarnCny', 'sessionStopCny',
  'turnStopTokens', 'sessionStopTokens',
  'loopRepeatThreshold',
  'subagentMaxCalls', 'subagentWarnCny', 'subagentStopCny',
])

/** Context/output numeric controls owned by an automatic SmartECO policy. */
export const CONTEXT_NUMERIC_FIELDS = Object.freeze([
  'contextWarnRatio', 'contextCompactRatio',
  'toolOutputWarnChars', 'toolOutputMaxChars', 'toolOutputMaxLines', 'toolOutputMaxTokens',
])

/** Non-numeric control toggles owned by automatic SmartECO policies. */
export const SMART_CONTROL_BOOLEANS = Object.freeze([
  'tokenLimitsEnabled', 'readRequireRange', 'handoffHeavyRun', 'handoffChecks', 'subagentsEnabled',
])

/** Mode selectors owned by automatic SmartECO policies. */
export const SMART_CONTROL_MODES = Object.freeze([
  'budgetMode', 'compactMode', 'toolOutputMode', 'loopPolicy', 'subagentPeakPolicy', 'handoffLauncher',
])

/** Extra command-pattern strings owned by automatic SmartECO policies. */
export const SMART_CONTROL_STRINGS = Object.freeze([
  'heavyCommandPatterns', 'checksCommandPatterns',
])

/** Every control field an automatic policy owns (all fields of "Control settings"). */
export const SMART_CONTROL_FIELDS = Object.freeze([
  ...SMART_NUMERIC_FIELDS, ...CONTEXT_NUMERIC_FIELDS,
  ...SMART_CONTROL_BOOLEANS, ...SMART_CONTROL_MODES, ...SMART_CONTROL_STRINGS,
])

/** The complete "Subagents" control group, including its master switch. */
export const SUBAGENT_CONTROL_FIELDS = Object.freeze([
  'subagentsEnabled', 'subagentMaxCalls', 'subagentWarnCny', 'subagentStopCny', 'subagentPeakPolicy',
])

const SMART_PRESETS = Object.freeze({
  auto: Object.freeze({
    increaseThresholdCny: 2.5,
    budgetMode: 'stop', turnWarnCny: 1.2, turnStopCny: 3, sessionWarnCny: 10, sessionStopCny: 60,
    tokenLimitsEnabled: false, turnStopTokens: 250000, sessionStopTokens: 2000000,
    loopPolicy: 'deny', loopRepeatThreshold: 3,
    subagentsEnabled: true, subagentMaxCalls: 40, subagentWarnCny: 1.2, subagentStopCny: 3, subagentPeakPolicy: 'deny',
    handoffHeavyRun: true, handoffChecks: true, handoffLauncher: 'bat',
    heavyCommandPatterns: '', checksCommandPatterns: '',
    contextWarnRatio: 0.6, contextCompactRatio: 0.75, compactMode: 'auto',
    toolOutputMode: 'trim', toolOutputWarnChars: 20000, toolOutputMaxChars: 16000, toolOutputMaxLines: 400, toolOutputMaxTokens: 4000,
    readRequireRange: true,
  }),
  'max-savings': Object.freeze({
    increaseThresholdCny: 1.5,
    budgetMode: 'stop', turnWarnCny: 0.8, turnStopCny: 2, sessionWarnCny: 6, sessionStopCny: 30,
    tokenLimitsEnabled: true, turnStopTokens: 150000, sessionStopTokens: 1000000,
    loopPolicy: 'deny', loopRepeatThreshold: 2,
    subagentsEnabled: true, subagentMaxCalls: 20, subagentWarnCny: 0.6, subagentStopCny: 1.2, subagentPeakPolicy: 'deny',
    handoffHeavyRun: true, handoffChecks: true, handoffLauncher: 'bat',
    heavyCommandPatterns: '', checksCommandPatterns: '',
    contextWarnRatio: 0.5, contextCompactRatio: 0.65, compactMode: 'auto',
    toolOutputMode: 'trim', toolOutputWarnChars: 8000, toolOutputMaxChars: 7000, toolOutputMaxLines: 200, toolOutputMaxTokens: 1500,
    readRequireRange: true,
  }),
  balanced: Object.freeze({
    increaseThresholdCny: 2.5,
    budgetMode: 'stop', turnWarnCny: 1.2, turnStopCny: 3, sessionWarnCny: 10, sessionStopCny: 60,
    tokenLimitsEnabled: false, turnStopTokens: 250000, sessionStopTokens: 2000000,
    loopPolicy: 'deny', loopRepeatThreshold: 3,
    subagentsEnabled: true, subagentMaxCalls: 40, subagentWarnCny: 1.2, subagentStopCny: 3, subagentPeakPolicy: 'deny',
    handoffHeavyRun: true, handoffChecks: true, handoffLauncher: 'bat',
    heavyCommandPatterns: '', checksCommandPatterns: '',
    contextWarnRatio: 0.6, contextCompactRatio: 0.75, compactMode: 'auto',
    toolOutputMode: 'trim', toolOutputWarnChars: 20000, toolOutputMaxChars: 16000, toolOutputMaxLines: 400, toolOutputMaxTokens: 4000,
    readRequireRange: true,
  }),
  quality: Object.freeze({
    increaseThresholdCny: 5,
    budgetMode: 'off', turnWarnCny: 2.5, turnStopCny: 8, sessionWarnCny: 20, sessionStopCny: 120,
    tokenLimitsEnabled: false, turnStopTokens: 600000, sessionStopTokens: 6000000,
    loopPolicy: 'deny', loopRepeatThreshold: 4,
    subagentsEnabled: true, subagentMaxCalls: 80, subagentWarnCny: 2.5, subagentStopCny: 5, subagentPeakPolicy: 'deny',
    handoffHeavyRun: false, handoffChecks: false, handoffLauncher: 'bat',
    heavyCommandPatterns: '', checksCommandPatterns: '',
    contextWarnRatio: 0.7, contextCompactRatio: 0.85, compactMode: 'auto',
    toolOutputMode: 'trim', toolOutputWarnChars: 30000, toolOutputMaxChars: 24000, toolOutputMaxLines: 600, toolOutputMaxTokens: 6000,
    readRequireRange: false,
  }),
})

function numericOr(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

const AUTO_MODE_RULES = Object.freeze({
  handoffHeavyRun: 'boolean',
  handoffChecks: 'boolean',
  readRequireRange: 'boolean',
  tokenLimitsEnabled: 'boolean',
  subagentPeakPolicy: ['allow', 'deny'],
  loopPolicy: ['off', 'deny'],
  toolOutputMode: ['warn', 'trim'],
  budgetMode: ['off', 'stop'],
})

function validAutoMode(key, value) {
  const rule = AUTO_MODE_RULES[key]
  if (rule === 'boolean') return typeof value === 'boolean'
  return Array.isArray(rule) && rule.includes(value)
}

/**
 * Return only the fields an automated SmartECO policy controls. `auto` uses
 * the supplied spend-derived thresholds and, when present, the mode choices
 * derived from observed chat history. Explicit policies use fixed presets.
 * `manual` returns an empty object so user-entered values stay untouched.
 */
export function buildSmartPolicyPreset(policy, thresholds = null, autoModes = null) {
  const base = SMART_PRESETS[policy]
  if (base === undefined) return {}
  const preset = { ...base }
  if (policy === 'auto' && thresholds !== null && typeof thresholds === 'object') {
    for (const key of [
      'increaseThresholdCny', 'turnWarnCny', 'turnStopCny', 'sessionWarnCny', 'sessionStopCny',
      'subagentMaxCalls', 'subagentWarnCny', 'subagentStopCny',
    ]) preset[key] = numericOr(thresholds[key], base[key])
  }
  if (policy === 'auto' && autoModes !== null && typeof autoModes === 'object') {
    for (const key of Object.keys(AUTO_MODE_RULES)) {
      // Peak-only subagents are forbidden whenever automatic SmartECO is on;
      // history cannot override this directive to allow them.
      if (key === 'subagentPeakPolicy') continue
      if (validAutoMode(key, autoModes[key])) preset[key] = autoModes[key]
    }
  }
  return preset
}

/**
 * Apply the selected automatic SmartECO preset. `manual` returns the settings
 * unchanged. SecContext is a separate on/off feature and has no policy presets.
 */
export function applyPolicyPresets(settings, {
  applySmart = false, smartPolicy = 'auto', smartThresholds = null, smartAutoModes = null, manualOverrides = [],
} = {}) {
  let next = { ...settings }
  if (applySmart && smartPolicy !== 'manual') {
    const locked = new Set(normalizeSmartManualOverrides(manualOverrides))
    const preset = buildSmartPolicyPreset(smartPolicy, smartThresholds, smartAutoModes)
    for (const [key, value] of Object.entries(preset)) {
      if (!locked.has(key)) next[key] = value
    }
  }
  return next
}

/**
 * Keep the stable order and drop unknown fields from persisted override ids.
 */
export function normalizeSmartManualOverrides(fields) {
  const source = fields instanceof Set ? fields : new Set(Array.isArray(fields) ? fields : [])
  return SMART_CONTROL_FIELDS.filter(key => source.has(key))
}

/**
 * Track fields the user changed while SmartECO was already enabled.
 *
 * SmartECO's own policy writes never create a lock. Locks survive profile
 * changes and restarts, but a fresh SmartECO enable starts a clean cycle and
 * turning SmartECO off clears every lock. Disabling the subagent group locks
 * all of its controls so hidden values cannot drift while the group is off.
 */
export function trackSmartManualOverrides(overrides, {
  smartWasOn = false, smartIsOn = false, internal = false,
  changedFields = [], subagentsEnabled = true,
} = {}) {
  if (!smartIsOn || !smartWasOn) return []
  const current = new Set(normalizeSmartManualOverrides(overrides))
  if (internal) return normalizeSmartManualOverrides(current)
  const changed = Array.isArray(changedFields) ? changedFields : []
  for (const key of changed) {
    if (SMART_CONTROL_FIELDS.includes(key)) current.add(key)
  }
  if (changed.includes('subagentsEnabled') && subagentsEnabled === false) {
    for (const key of SUBAGENT_CONTROL_FIELDS) current.add(key)
  }
  return normalizeSmartManualOverrides(current)
}
