/**
 * Deterministic, local optimization helpers.
 *
 * Token estimates are heuristics, not provider tokenizer counts. Exact billed
 * usage remains sourced from provider TokenUsage in forecast.js.
 */

/** Conservative multilingual text estimate; never presented as exact usage. */
export function estimateTokensApprox(text) {
  const value = typeof text === 'string' ? text : String(text ?? '')
  if (value.length === 0) return 0
  // CJK/Cyrillic and punctuation generally tokenize more densely than ASCII.
  let weighted = 0
  for (const char of value) {
    if (/\s/.test(char)) weighted += 0.25
    else if (/[A-Za-z0-9_]/.test(char)) weighted += 0.27
    else if (/[\u0400-\u04FF]/.test(char)) weighted += 0.55
    else if (/[\u2E80-\u9FFF]/.test(char)) weighted += 1
    else weighted += 0.65
  }
  return Math.max(1, Math.ceil(weighted))
}

const SIMPLE = /(\b(?:hello|hi|thanks|translate|translation)\b|переведи|перевод|привет|спасибо|что такое|объясни кратко)/i
const COMPLEX = /(?:\b(?:architecture|refactor|debug|investigate|audit|migration|design|implement)\b|реализуй|разработай|архитектур|рефактор|отлад|исследуй|аудит|миграц|оптимиз|проект целиком)/i
const CODE = /```|function\s+\w+|class\s+\w+|import\s+[\w{*]|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:build|test)|\b(stack trace|traceback|compile error)\b/i

/** Cheap local task classifier; intentionally returns confidence/reason. */
export function classifyTask(text) {
  const value = typeof text === 'string' ? text.trim() : ''
  const length = value.length
  const hasCode = CODE.test(value)
  const complexHits = (value.match(new RegExp(COMPLEX.source, 'gi')) ?? []).length
  if (hasCode || complexHits >= 2 || length > 5000) {
    return { kind: hasCode ? 'programming' : 'complex-analysis', complexity: 'complex', confidence: 0.72, reason: hasCode ? 'code-or-stacktrace' : 'complex-keywords-or-length' }
  }
  if (length < 240 && SIMPLE.test(value)) {
    return { kind: 'simple', complexity: 'simple', confidence: 0.78, reason: 'short-simple-request' }
  }
  if (length < 500 && complexHits === 0) {
    return { kind: 'general', complexity: 'moderate', confidence: 0.55, reason: 'short-general-request' }
  }
  return { kind: 'general-analysis', complexity: 'moderate', confidence: 0.45, reason: 'default-moderate' }
}

/** Resolve the selected optimization profile into bounded local policies. */
export function resolveOptimizationPolicy(smartProfile, contextProfile, task) {
  const complexity = task?.complexity ?? 'moderate'
  let profile = smartProfile ?? 'auto'
  if (profile === 'auto') profile = complexity === 'simple' ? 'max-savings' : complexity === 'complex' ? 'quality' : 'balanced'
  const manual = profile === 'manual'
  let context = contextProfile ?? 'auto'
  if (context === 'auto') context = complexity === 'complex' ? 'work' : complexity === 'simple' ? 'economy' : 'work'
  const outputTokenBudget = profile === 'max-savings' ? 1200 : profile === 'quality' ? 6000 : manual ? 0 : 3000
  const preserveErrors = true
  return { profile, contextProfile: context, outputTokenBudget, preserveErrors, taskKind: task?.kind ?? 'unknown', reason: task?.reason ?? 'default' }
}

const IMPORTANT_LINE = /(error|exception|failed|failure|fatal|warning|warn:|traceback|stack trace|assert|panic|segmentation fault|not found|permission denied|ошибк|исключени|сбой|не найден|отказано)/i

/**
 * Select a compact, useful excerpt. Keeps important diagnostic lines, then
 * fills remaining space with the beginning/end. The original is expected to
 * be persisted by the caller before replacing model-visible content.
 * When maxTokens is supplied, the character limit is reduced just enough for
 * the conservative local token estimate to stay within that token budget.
 */
export function selectToolExcerpt(text, maxChars, toolName = '', maxTokens = 0) {
  const source = typeof text === 'string' ? text : String(text ?? '')
  const make = limitInput => {
    const limit = Math.max(0, Math.floor(limitInput))
    if (limit === 0 || source.length <= limit) return { text: source, omittedChars: 0, strategy: 'unchanged' }
    const lines = source.split(/\r?\n/)
    const name = String(toolName).toLowerCase()
    const diagnostics = lines.filter(line => IMPORTANT_LINE.test(line))
    const diagnosticBudget = Math.floor(limit * 0.45)
    const keptDiagnostics = []
    let diagnosticChars = 0
    for (const line of diagnostics) {
      const next = line.length + 1
      if (diagnosticChars + next > diagnosticBudget) break
      keptDiagnostics.push(line)
      diagnosticChars += next
    }
    const remaining = Math.max(0, limit - diagnosticChars - 120)
    const headSize = Math.floor(remaining * (/(read|file)/.test(name) ? 0.55 : 0.4))
    const tailSize = remaining - headSize
    const head = source.slice(0, headSize)
    const tail = tailSize > 0 ? source.slice(-tailSize) : ''
    const diagnosticBlock = keptDiagnostics.length ? `\n[важные диагностические строки]\n${keptDiagnostics.join('\n')}\n` : ''
    const result = (head + diagnosticBlock + tail).slice(0, limit)
    return { text: result, omittedChars: Math.max(0, source.length - result.length), strategy: keptDiagnostics.length ? 'diagnostic-head-tail' : 'head-tail' }
  }
  const base = make(maxChars)
  const tokenCap = Number.isFinite(maxTokens) && maxTokens > 0 ? Math.floor(maxTokens) : 0
  if (tokenCap === 0 || source.length === 0 || estimateTokensApprox(base.text) <= tokenCap) return base
  // Binary-search the largest character budget whose excerpt still fits the token budget.
  let low = 1
  let high = Math.max(1, Math.floor(maxChars))
  let best = null
  while (low <= high) {
    const mid = Math.floor((low + high) / 2)
    const attempt = make(mid)
    if (estimateTokensApprox(attempt.text) <= tokenCap) {
      best = attempt
      low = mid + 1
    } else {
      high = mid - 1
    }
  }
  return best ?? make(1)
}

/** Protective floor used while core mode is on (same shape as the quality preset). */
export const CORE_OUTPUT_FLOOR_CHARS = 24000
export const CORE_OUTPUT_FLOOR_LINES = 600
export const CORE_OUTPUT_FLOOR_TOKENS = 6000

/** Core protection also lifts budget and subagent limits to the quality preset. */
export const CORE_BUDGET_FLOORS = Object.freeze({
  turnWarnCny: 2.5, turnStopCny: 8,
  sessionWarnCny: 20, sessionStopCny: 120,
  turnStopTokens: 600000, sessionStopTokens: 6000000,
})
export const CORE_SUBAGENT_FLOORS = Object.freeze({
  subagentMaxCalls: 80, subagentWarnCny: 2.5, subagentStopCny: 5,
})

/**
 * Return the settings effective for enforcement under core protection.
 * Only positive limits are raised; a zero/disabled limit stays disabled, and
 * enforcement modes (budgetMode/loopPolicy/subagentPeakPolicy) are unchanged.
 * Extra command patterns and handoff toggles are preserved as configured.
 */
export function applyCoreProtection(settings = {}) {
  if (settings?.coreMode !== true) return settings
  const next = { ...settings }
  for (const [key, floor] of Object.entries({ ...CORE_BUDGET_FLOORS, ...CORE_SUBAGENT_FLOORS })) {
    if (Number.isFinite(next[key]) && next[key] > 0) next[key] = Math.max(next[key], floor)
  }
  return next
}

/**
 * Return settings effective for subagent enforcement. Turning the group off
 * neutralizes its limits and peak ban without erasing the stored values.
 */
export function applySubagentControls(settings = {}) {
  if (settings?.subagentsEnabled !== false) return settings
  return {
    ...settings,
    subagentMaxCalls: 0,
    subagentWarnCny: 0,
    subagentStopCny: 0,
    subagentPeakPolicy: 'allow',
  }
}

/** Core floors plus the subagent group master switch for runtime enforcement. */
export function applyEffectiveControls(settings = {}) {
  return applySubagentControls(applyCoreProtection(settings))
}

/**
 * Preserve native tool output after a controller quality rollback.
 * Core mode no longer disables SmartECO: it raises the tool-output limit to
 * the quality-preset floor (implemented by the caller), while errors,
 * non-text content and full saved outputs stay protected.
 */
export function applyOptimizationGuards(policy, _settings = {}) {
  if (policy?.safetyLock !== true) return policy
  return { ...policy, profile: 'quality', contextProfile: 'manual', outputTokenBudget: 0, preserveErrors: true, safetyLock: true }
}

/**
 * Conservative compaction decision. Returns `unknown` rather than pretending
 * a monetary saving is proven when no usable history is available.
 */
export function evaluateCompactionEconomics({
  usedTokens, contextWindow, averageStepCostCny, cacheHitRatio,
  estimatedReductionRatio = 0.30, safetyRatio = 0.92,
} = {}) {
  const used = Number.isFinite(usedTokens) && usedTokens > 0 ? usedTokens : null
  const window = Number.isFinite(contextWindow) && contextWindow > 0 ? contextWindow : null
  const ratio = used !== null && window !== null ? used / window : null
  if (ratio === null) return { decision: 'unknown', reason: 'context-metrics-unavailable', ratio: null, estimatedNetSavingCny: null }
  // At extreme pressure, safety takes precedence over a speculative cost model.
  if (ratio >= safetyRatio) return { decision: 'compact', reason: 'context-safety-threshold', ratio, estimatedNetSavingCny: null }
  if (!(Number.isFinite(averageStepCostCny) && averageStepCostCny > 0)) {
    return { decision: ratio >= 0.82 ? 'compact' : 'defer', reason: 'no-cost-baseline', ratio, estimatedNetSavingCny: null }
  }
  const hit = Number.isFinite(cacheHitRatio) ? Math.min(1, Math.max(0, cacheHitRatio)) : 0
  const savedTokens = used * Math.max(0, Math.min(0.7, estimatedReductionRatio))
  // Deliberately conservative heuristic: compaction cost estimated as 35% of
  // recent average call; cache disruption penalty rises with observed hit rate.
  const compactionCost = averageStepCostCny * 0.35
  const cachePenalty = averageStepCostCny * hit * 0.20
  const futureCallEquivalent = Math.max(1, Math.ceil((ratio - 0.55) * 4))
  const projectedSaving = averageStepCostCny * futureCallEquivalent * Math.min(0.55, savedTokens / used)
  const net = projectedSaving - compactionCost - cachePenalty
  return {
    decision: net > 0 ? 'compact' : 'defer',
    reason: net > 0 ? 'estimated-positive-net-saving' : 'estimated-compaction-cost-exceeds-saving',
    ratio, estimatedNetSavingCny: net, projectedSavingCny: projectedSaving,
    estimatedCompactionCostCny: compactionCost, estimatedCachePenaltyCny: cachePenalty,
    estimate: 'heuristic-not-billed-usage',
  }
}
