/** Persistent user settings of @local/token-forecast. */
export const SETTINGS_VERSION = 4

export const DEFAULT_SETTINGS = Object.freeze({
  /** Warn in chat when the forecast cost exceeds increaseThresholdCny. */
  warnIncrease: true,
  /** Default threshold of the "повышение" warning, CNY. */
  increaseThresholdCny: 2.5,
  /** Warn in chat when the forecast cost exceeds the available CNY balance. */
  warnExceed: true,
  /** When true, reserveCny is subtracted from the balance for the exceed warning. */
  useReserve: false,
  /** Optional reserve amount in CNY. */
  reserveCny: 5,
  /** Show a forecast notice for every new human message in the chat. */
  notifyEachRequest: true,
  /** Warn in chat when the session budget warning threshold is reached. */
  notifySessionBudget: true,
  /** Warn in chat when the turn budget warning threshold is reached. */
  notifyTurnBudget: true,
  /** Warn in chat when the repeated-call streak reaches the threshold. */
  notifyLoop: true,
  /** Show chat warnings when context pressure reaches contextWarnRatio. */
  notifyContextPressure: true,
  /** Let the agent maintain a written expense chronology (costs extra tokens). */
  agentChronology: false,
  /** Warn in chat while peak pricing is active (off-peak is not active). UI only. */
  warnPeak: false,
  /** 'off' | 'stop'. Legacy 'warn' normalizes to 'stop'; alerts use notifyTurnBudget/notifySessionBudget. */
  budgetMode: 'stop',
  turnWarnCny: 1.2,
  turnStopCny: 3,
  sessionWarnCny: 10,
  sessionStopCny: 60,
  tokenLimitsEnabled: false,
  turnStopTokens: 0,
  sessionStopTokens: 0,
  contextWarnRatio: 0.6,
  contextCompactRatio: 0.75,
  /** 'off' | 'warn' | 'auto' (auto uses the built-in compaction service). */
  compactMode: 'warn',
  toolOutputWarnChars: 20000,
  toolOutputMaxChars: 20000,
  toolOutputMaxLines: 400,
  /** 'warn' | 'trim'. */
  toolOutputMode: 'trim',
  readRequireRange: true,
  loopRepeatThreshold: 3,
  /** 'off' | 'deny'. Legacy 'warn' normalizes to 'off'; alerts use notifyLoop. */
  loopPolicy: 'off',
  /** Master switch for the subagent control group (limits and peak policy). */
  subagentsEnabled: true,
  subagentMaxCalls: 50,
  subagentWarnCny: 1.2,
  subagentStopCny: 2,
  /** 'allow' | 'deny'. Legacy 'warn' normalizes to 'allow'; alerts use notifySubagentPeak. */
  subagentPeakPolicy: 'allow',
  /** Smart preset was applied from the user's spend across all chats. */
  smartMode: false,
  /** Stage 10: opt-in local adaptive controller with quality/error rollback. */
  adaptiveControllerEnabled: false,
  /** Adaptive optimizer profile: auto, max-savings, balanced, quality or manual. */
  smartModeProfile: 'auto',
  /** Recalculate spend-derived thresholds after new local chat usage. */
  dynamicProfile: false,
  /** Show the subagent peak-price warning in the chat and notifications. */
  notifySubagentPeak: true,
  /** Practical context policy: auto, economy, work, full or manual. */
  smartContextProfile: 'auto',
  /** Approximate token budget for tool output (chars/4 fallback; not tokenizer-exact). */
  toolOutputMaxTokens: 4000,
  coreMode: false,
  /** Heavy builds/renders: block the command and prepare a manual launcher. */
  handoffHeavyRun: false,
  handoffChecks: false,
  /** Additional command patterns, one per line or comma-separated. */
  heavyCommandPatterns: '',
  checksCommandPatterns: '',
  /** 'bat' (ps1 + bat wrapper), 'ps1' or 'cmd'. */
  handoffLauncher: 'bat',
  /** Smart context: local reasoning-effort advice and a short goal anchor. */
  smartContextEnabled: false,
  /** Recommend and apply reasoning effort. Off makes smart context core-mode compatible. */
  smartContextReasoning: true,
  /** Inject the short goal anchor at step boundaries when smart context is on. */
  smartContextGoalAnchor: true,
  /** Maximum goal-anchor injections per turn (0..3). */
  smartContextMaxInjectionsPerTurn: 1,
})

const BOOLEAN_KEYS = [
  'warnIncrease', 'warnExceed', 'useReserve', 'notifyEachRequest', 'notifyContextPressure', 'agentChronology', 'warnPeak',
  'tokenLimitsEnabled', 'readRequireRange', 'smartMode', 'adaptiveControllerEnabled', 'coreMode', 'handoffHeavyRun', 'handoffChecks',
  'smartContextEnabled', 'smartContextReasoning', 'smartContextGoalAnchor', 'dynamicProfile', 'notifySubagentPeak',
  'notifySessionBudget', 'notifyTurnBudget', 'notifyLoop', 'subagentsEnabled',
]

const NUMBER_KEYS = {
  increaseThresholdCny: { min: 0, max: 1_000_000_000, integer: false },
  reserveCny: { min: 0, max: 1_000_000_000, integer: false },
  turnWarnCny: { min: 0, max: 1_000_000_000, integer: false },
  turnStopCny: { min: 0, max: 1_000_000_000, integer: false },
  sessionWarnCny: { min: 0, max: 1_000_000_000, integer: false },
  sessionStopCny: { min: 0, max: 1_000_000_000, integer: false },
  turnStopTokens: { min: 0, max: 1_000_000_000_000, integer: true },
  sessionStopTokens: { min: 0, max: 1_000_000_000_000, integer: true },
  contextWarnRatio: { min: 0.01, max: 0.99, integer: false },
  contextCompactRatio: { min: 0.01, max: 1, integer: false },
  toolOutputWarnChars: { min: 0, max: 1_000_000_000, integer: true },
  toolOutputMaxChars: { min: 0, max: 1_000_000_000, integer: true },
  toolOutputMaxLines: { min: 0, max: 1_000_000_000, integer: true },
  loopRepeatThreshold: { min: 1, max: 10_000, integer: true },
  subagentMaxCalls: { min: 1, max: 100_000, integer: true },
  subagentWarnCny: { min: 0, max: 1_000_000_000, integer: false },
  subagentStopCny: { min: 0, max: 1_000_000_000, integer: false },
  smartContextMaxInjectionsPerTurn: { min: 0, max: 3, integer: true },
  toolOutputMaxTokens: { min: 0, max: 1_000_000, integer: true },
}

const ENUM_KEYS = {
  budgetMode: ['off', 'warn', 'stop'],
  compactMode: ['off', 'warn', 'auto'],
  toolOutputMode: ['warn', 'trim'],
  loopPolicy: ['off', 'warn', 'deny'],
  subagentPeakPolicy: ['allow', 'warn', 'deny'],
  handoffLauncher: ['bat', 'ps1', 'cmd'],
  smartModeProfile: ['auto', 'max-savings', 'balanced', 'quality', 'manual'],
  smartContextProfile: ['auto', 'economy', 'work', 'full', 'manual'],
}

const STRING_KEYS = {
  heavyCommandPatterns: { maxLength: 5000 },
  checksCommandPatterns: { maxLength: 5000 },
}

/**
 * Normalize settings read from disk or sent by a client.
 * @param {unknown} raw candidate settings.
 * @param {boolean} allowPartial whether missing fields fall back to defaults.
 * @returns normalized settings object.
 */
/**
 * Apply a settings patch to the current normalized settings. This keeps older
 * clients and UI snapshots that omit newly introduced keys backward compatible
 * while still validating the complete resulting settings object strictly.
 */
export function mergeSettingsPatch(current, patch) {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
    throw new TypeError('settings must be an object')
  }
  return normalizeSettings({ ...(current ?? DEFAULT_SETTINGS), ...patch }, false)
}

export function normalizeSettings(raw, allowPartial = true) {
  let source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  // Version 1 stored smartMode as off/advise/auto (keyword classification).
  // The redesigned smart mode is an applied spend-based preset, so old enum
  // values never mean "enabled"; the user enables it with the big button.
  if (typeof source.smartMode === 'string') source = { ...source, smartMode: false }
  const result = {}
  for (const key of BOOLEAN_KEYS) {
    if (typeof source[key] === 'boolean') result[key] = source[key]
    else if (!allowPartial) throw new TypeError(`settings.${key} must be a boolean`)
    else result[key] = DEFAULT_SETTINGS[key]
  }
  for (const [key, spec] of Object.entries(NUMBER_KEYS)) {
    if (source[key] !== undefined) {
      const value = Number(source[key])
      let valid = Number.isFinite(value) && value >= spec.min && value <= spec.max
      if (valid && spec.integer && !Number.isInteger(value)) valid = false
      if (!valid) {
        if (!allowPartial) throw new TypeError(`settings.${key} must be a ${spec.integer ? 'safe integer' : 'finite number'} between ${spec.min} and ${spec.max}`)
        result[key] = DEFAULT_SETTINGS[key]
      } else {
        result[key] = spec.integer ? value : Math.round(value * 10000) / 10000
      }
    } else if (!allowPartial) {
      throw new TypeError(`settings.${key} is required`)
    } else {
      result[key] = DEFAULT_SETTINGS[key]
    }
  }
  for (const [key, allowed] of Object.entries(ENUM_KEYS)) {
    if (allowed.includes(source[key])) {
      if (key === 'smartContextProfile') result[key] = 'auto'
      else if (key === 'budgetMode' && source[key] === 'warn') result[key] = 'stop'
      else if (key === 'loopPolicy' && source[key] === 'warn') result[key] = 'off'
      else if (key === 'subagentPeakPolicy' && source[key] === 'warn') result[key] = 'allow'
      else result[key] = source[key]
    }
    else if (!allowPartial) throw new TypeError(`settings.${key} must be one of ${allowed.join(', ')}`)
    else result[key] = DEFAULT_SETTINGS[key]
  }
  for (const [key, spec] of Object.entries(STRING_KEYS)) {
    if (typeof source[key] === 'string' && source[key].length <= spec.maxLength) result[key] = source[key]
    else if (!allowPartial) throw new TypeError(`settings.${key} must be a string of at most ${spec.maxLength} characters`)
    else result[key] = DEFAULT_SETTINGS[key]
  }
  return result
}

/**
 * Legacy defaults that were replaced by the real-spend defaults. Only values
 * still equal to the old stock default are migrated, so deliberate custom
 * limits survive the upgrade.
 */
const LEGACY_DEFAULTS = {
  increaseThresholdCny: [10, 2.5],
  turnWarnCny: [4, 1.2],
  turnStopCny: [5, 3],
  sessionWarnCny: [15, 10],
  sessionStopCny: [20, 60],
  subagentMaxCalls: [8, 50],
  subagentWarnCny: [1.5, 1.2],
}

/** Upgrade version 1 settings whose budget values are still stock defaults. */
export function migrateLegacySettings(raw, normalized) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const result = { ...normalized }
  for (const [key, [from, to]] of Object.entries(LEGACY_DEFAULTS)) {
    if (source[key] === from) result[key] = to
  }
  if (typeof source.smartMode === 'string') result.smartMode = false
  return result
}

/** The fields are persisted and returned in this stable order. */
export function publicSettings(settings) {
  return {
    warnIncrease: settings.warnIncrease,
    increaseThresholdCny: settings.increaseThresholdCny,
    warnExceed: settings.warnExceed,
    useReserve: settings.useReserve,
    reserveCny: settings.reserveCny,
    notifyEachRequest: settings.notifyEachRequest,
    notifySessionBudget: settings.notifySessionBudget,
    notifyTurnBudget: settings.notifyTurnBudget,
    notifyLoop: settings.notifyLoop,
    notifyContextPressure: settings.notifyContextPressure,
    agentChronology: settings.agentChronology,
    warnPeak: settings.warnPeak,
    budgetMode: settings.budgetMode,
    turnWarnCny: settings.turnWarnCny,
    turnStopCny: settings.turnStopCny,
    sessionWarnCny: settings.sessionWarnCny,
    sessionStopCny: settings.sessionStopCny,
    tokenLimitsEnabled: settings.tokenLimitsEnabled,
    turnStopTokens: settings.turnStopTokens,
    sessionStopTokens: settings.sessionStopTokens,
    contextWarnRatio: settings.contextWarnRatio,
    contextCompactRatio: settings.contextCompactRatio,
    compactMode: settings.compactMode,
    toolOutputWarnChars: settings.toolOutputWarnChars,
    toolOutputMaxChars: settings.toolOutputMaxChars,
    toolOutputMaxLines: settings.toolOutputMaxLines,
    toolOutputMode: settings.toolOutputMode,
    readRequireRange: settings.readRequireRange,
    loopRepeatThreshold: settings.loopRepeatThreshold,
    loopPolicy: settings.loopPolicy,
    subagentsEnabled: settings.subagentsEnabled,
    subagentMaxCalls: settings.subagentMaxCalls,
    subagentWarnCny: settings.subagentWarnCny,
    subagentStopCny: settings.subagentStopCny,
    subagentPeakPolicy: settings.subagentPeakPolicy,
    smartMode: settings.smartMode,
    adaptiveControllerEnabled: settings.adaptiveControllerEnabled,
    smartModeProfile: settings.smartModeProfile,
    dynamicProfile: settings.dynamicProfile,
    notifySubagentPeak: settings.notifySubagentPeak,
    smartContextProfile: settings.smartContextProfile,
    toolOutputMaxTokens: settings.toolOutputMaxTokens,
    coreMode: settings.coreMode,
    handoffHeavyRun: settings.handoffHeavyRun,
    handoffChecks: settings.handoffChecks,
    heavyCommandPatterns: settings.heavyCommandPatterns,
    checksCommandPatterns: settings.checksCommandPatterns,
    handoffLauncher: settings.handoffLauncher,
    smartContextEnabled: settings.smartContextEnabled,
    smartContextReasoning: settings.smartContextReasoning,
    smartContextGoalAnchor: settings.smartContextGoalAnchor,
    smartContextMaxInjectionsPerTurn: settings.smartContextMaxInjectionsPerTurn,
  }
}
