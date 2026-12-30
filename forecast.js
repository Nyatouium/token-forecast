/**
 * Pure analysis of a DSH Session log for token spending, plus the heuristic
 * forecast of the work that is still ahead in the current user request.
 *
 * Actual spend is exact to the provider-reported TokenUsage of every billed
 * assistant attempt and is priced at the tariff band (peak/off-peak) of that
 * attempt's timestamp. The forecast of future attempts is deliberately a
 * transparent estimate: prompt complexity gives a base number of model calls,
 * an unusually long running chain raises that estimate as calls accumulate,
 * and each remaining call is priced from the projected context size, observed
 * average output length, observed cache-hit ratio, and the current tariff.
 */
import {
  DEFAULT_MODEL_ID, emptyUsage, normalizeModelId, normalizeUsage, priceUsage, tariffAt,
} from './pricing.js'

/** Pull concatenated text blocks out of a message content value. */
export function extractText(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block && block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('')
}

function lastStreamUsage(event) {
  const stream = event?.data?.stream
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record && record.type === 'chunk' && record.chunk && record.chunk.type === 'usage' && record.chunk.usage) {
      return record.chunk.usage
    }
  }
  return undefined
}

/** Provider usage of one billed model attempt, if the event carries it. */
export function usageOfEvent(event) {
  if (event.type === 'assistant/message') {
    if (event.data?.usage && typeof event.data.usage === 'object') return event.data.usage
    return lastStreamUsage(event)
  }
  if (event.type === 'assistant/attempt') {
    if (event.data?.usage && typeof event.data.usage === 'object') return event.data.usage
    return lastStreamUsage(event)
  }
  return undefined
}

function routeModelOfEvent(event) {
  const data = event?.data
  const candidates = [
    data?.message?.source?.model,
    data?.route?.model,
    data?.model,
  ]
  for (const value of candidates) {
    if (typeof value === 'string' && value.length > 0) return value
  }
  return undefined
}

function copyUsage(usage) {
  return {
    uncachedInputTokens: usage.uncachedInputTokens,
    cacheReadTokens: usage.cacheReadTokens,
    cacheWriteTokens: usage.cacheWriteTokens,
    outputTokens: usage.outputTokens,
    reasoningTokens: usage.reasoningTokens,
    inputTokens: usage.inputTokens,
    totalTokens: usage.totalTokens,
    costCny: usage.costCny,
    calls: usage.calls,
  }
}

/**
 * Scan one durable Session log.
 * @param {readonly any[]} events session log in seq order.
 * @param {number} now current epoch milliseconds.
 * @returns complete actual usage, per-Turn records, human messages and observed statistics.
 */
export function analyzeSession(events, now = Date.now(), options = {}) {
  const totals = emptyUsage()
  const turns = []
  const byTurn = new Map()
  const pendingUsers = []
  const humanMessages = []
  let openTurn = null
  let observedModelId
  let outputSum = 0
  let promptSum = 0
  let cacheReadSum = 0
  let cacheMissSum = 0
  let cacheWriteSum = 0
  let callCount = 0
  let lastStep = null
  let lastModelSelection = null
  const toolNames = new Map()
  const toolOutputs = new Map()
  const pendingReadCalls = new Set()
  let largeReadWithoutRange = 0
  let loopCurrent = { key: null, streak: 0, name: null, seq: null }
  let loopMax = 0
  let loopMaxName = null

  const attach = (record, item) => {
    record.userMessages.push(item)
    if (record.promptText === undefined) record.promptText = item.prompt
    return item
  }

  // A forked child log starts with a copy of the parent's prefix, closed by a
  // `session/end-seed` marker with `data.inherited = true`. Those events were
  // already billed by the ancestor and must not be counted again in the child.
  let startIndex = 0
  if (options.excludeInherited === true) {
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const event = events[index]
      if (event?.type === 'session/end-seed' && event.data?.inherited === true) {
        startIndex = index + 1
        break
      }
    }
  }
  for (let index = startIndex; index < events.length; index += 1) {
    const event = events[index]
    if (event === null || typeof event !== 'object') continue
    if (event.type === 'model/selection') {
      const selection = event.data
      if (selection && typeof selection.provider === 'string' && selection.provider.length > 0
        && typeof selection.model === 'string' && selection.model.length > 0) {
        lastModelSelection = {
          provider: selection.provider,
          model: selection.model,
          ...(typeof selection.reasoningEffort === 'string' && selection.reasoningEffort.length > 0
            ? { reasoningEffort: selection.reasoningEffort }
            : {}),
        }
      }
      continue
    }
    if (event.type === 'request/header') {
      const config = event.data?.header?.config
      if (config && typeof config.provider === 'string' && config.provider.length > 0
        && typeof config.model === 'string' && config.model.length > 0) {
        lastModelSelection = {
          provider: config.provider,
          model: config.model,
          ...(typeof config.reasoningEffort === 'string' && config.reasoningEffort.length > 0
            ? { reasoningEffort: config.reasoningEffort }
            : {}),
        }
      }
      continue
    }
    if (event.type === 'user/message') {
      const prompt = extractText(event.data.content)
      const human = event.data?.source?.kind === 'user'
      const item = { seq: event.seq, time: event.time ?? now, prompt: prompt.trim().length > 0 ? prompt : '(сообщение без текста)', turn: null, human }
      if (human) humanMessages.push(item)
      if (openTurn !== null) {
        item.turn = openTurn.turn
        attach(openTurn, item)
      } else {
        pendingUsers.push(item)
      }
      continue
    }
    if (event.type === 'tool/call') {
      const name = typeof event.data?.name === 'string' && event.data.name.length > 0 ? event.data.name : 'tool'
      let args
      let parsedArgs = null
      if (typeof event.data?.arguments === 'string') {
        try {
          parsedArgs = JSON.parse(event.data.arguments)
          args = JSON.stringify(parsedArgs)
        } catch { args = event.data.arguments }
      } else {
        parsedArgs = event.data?.arguments ?? null
        args = JSON.stringify(parsedArgs ?? '')
      }
      if (typeof event.data?.callId === 'string') {
        toolNames.set(event.data.callId, name)
        if (/^(?:read|read_file|view_file|open_file)$/i.test(name)
          && parsedArgs !== null && typeof parsedArgs === 'object' && !Array.isArray(parsedArgs)) {
          const hasRange = ['offset', 'limit', 'start_line', 'end_line', 'startLine', 'endLine', 'start', 'end']
            .some(key => parsedArgs[key] !== undefined && parsedArgs[key] !== null)
          if (!hasRange) pendingReadCalls.add(event.data.callId)
        }
      }
      const key = name + '\u0000' + args
      if (loopCurrent.key === key) {
        loopCurrent.streak += 1
      } else {
        loopCurrent = { key, streak: 1, name, seq: event.seq }
      }
      if (loopCurrent.streak > loopMax) {
        loopMax = loopCurrent.streak
        loopMaxName = name
      }
      continue
    }
    if (event.type === 'tool/result') {
      const callId = event.data?.message?.toolCallId ?? event.data?.callId
      const name = toolNames.get(callId) ?? 'tool'
      const text = extractText(event.data?.message?.content ?? event.data?.content)
      const lines = text.length === 0 ? 0 : text.split('\n').length
      if (typeof callId === 'string' && pendingReadCalls.delete(callId) && (text.length > 8000 || lines > 200)) {
        largeReadWithoutRange += 1
      }
      let stat = toolOutputs.get(name)
      if (stat === undefined) {
        stat = { name, results: 0, chars: 0, lines: 0, maxChars: 0, maxLines: 0 }
        toolOutputs.set(name, stat)
      }
      stat.results += 1
      stat.chars += text.length
      stat.lines += lines
      stat.maxChars = Math.max(stat.maxChars, text.length)
      stat.maxLines = Math.max(stat.maxLines, lines)
      continue
    }
    if (event.type === 'turn/start') {
      const turn = Number(event.data?.turn)
      if (!Number.isSafeInteger(turn)) continue
      let record = byTurn.get(turn)
      if (record === undefined) {
        record = {
          turn,
          startSeq: event.seq,
          startTime: event.time ?? now,
          endTime: null,
          userMessages: [],
          promptText: undefined,
          usage: emptyUsage(),
          calls: 0,
          promptTokens: [],
          lastPromptTokens: null,
          modelId: undefined,
        }
        byTurn.set(turn, record)
        turns.push(record)
      }
      while (pendingUsers.length > 0) {
        const item = pendingUsers.shift()
        item.turn = turn
        attach(record, item)
      }
      openTurn = record
      continue
    }
    if (event.type === 'turn/end') {
      const turn = Number(event.data?.turn)
      const record = byTurn.get(turn)
      if (record !== undefined && record.endTime === null) record.endTime = event.time ?? now
      if (openTurn !== null && openTurn.turn === turn) openTurn = null
      continue
    }
    if (event.type === 'assistant/message' || event.type === 'assistant/attempt') {
      const rawUsage = usageOfEvent(event)
      const routeModel = routeModelOfEvent(event)
      const modelId = routeModel ?? observedModelId ?? DEFAULT_MODEL_ID
      if (routeModel !== undefined) observedModelId = routeModel
      const record = byTurn.get(Number(event.data?.turn))
      if (routeModel !== undefined && record !== undefined) record.modelId = routeModel
      if (rawUsage === undefined || rawUsage === null) continue
      const normalized = normalizeUsage(rawUsage)
      if (normalized.totalTokens <= 0) continue
      const time = event.time ?? now
      const priced = priceUsage(rawUsage, modelId, time)
      totals.uncachedInputTokens += priced.usage.uncachedInputTokens
      totals.cacheReadTokens += priced.usage.cacheReadTokens
      totals.cacheWriteTokens += priced.usage.cacheWriteTokens
      totals.outputTokens += priced.usage.outputTokens
      totals.reasoningTokens += priced.usage.reasoningTokens
      totals.inputTokens += priced.usage.inputTokens
      totals.totalTokens += priced.usage.totalTokens
      totals.costCny += priced.costCny
      totals.calls += 1
      cacheReadSum += priced.usage.cacheReadTokens
      cacheMissSum += priced.usage.uncachedInputTokens
      cacheWriteSum += priced.usage.cacheWriteTokens
      outputSum += priced.usage.outputTokens
      promptSum += priced.usage.inputTokens
      callCount += 1
      if (record !== undefined) {
        record.usage.uncachedInputTokens += priced.usage.uncachedInputTokens
        record.usage.cacheReadTokens += priced.usage.cacheReadTokens
        record.usage.cacheWriteTokens += priced.usage.cacheWriteTokens
        record.usage.outputTokens += priced.usage.outputTokens
        record.usage.reasoningTokens += priced.usage.reasoningTokens
        record.usage.inputTokens += priced.usage.inputTokens
        record.usage.totalTokens += priced.usage.totalTokens
        record.usage.costCny += priced.costCny
        record.usage.calls += 1
        record.calls += 1
        record.promptTokens.push(priced.usage.inputTokens)
        record.lastPromptTokens = priced.usage.inputTokens
        if (routeModel !== undefined) record.modelId = routeModel
      }
      lastStep = {
        time,
        costCny: priced.costCny,
        totalTokens: priced.usage.totalTokens,
        inputTokens: priced.usage.inputTokens,
        cacheReadTokens: priced.usage.cacheReadTokens,
        cacheWriteTokens: priced.usage.cacheWriteTokens,
        outputTokens: priced.usage.outputTokens,
        reasoningTokens: priced.usage.reasoningTokens,
        modelId: normalizeModelId(observedModelId ?? DEFAULT_MODEL_ID),
      }
    }
  }

  const cachedDenominator = cacheReadSum + cacheMissSum + cacheWriteSum
  const topToolOutputs = [...toolOutputs.values()]
    .sort((left, right) => right.chars - left.chars || right.maxChars - left.maxChars)
    .slice(0, 3)
  return {
    analyzedAt: now,
    totals: copyUsage(totals),
    turns,
    openTurn,
    pendingUsers,
    humanMessages,
    lastHumanMessage: humanMessages.length > 0 ? humanMessages[humanMessages.length - 1] : undefined,
    lastModelId: normalizeModelId(observedModelId ?? DEFAULT_MODEL_ID),
    lastModelSelection,
    statistics: {
      callCount,
      averageOutputTokens: callCount > 0 ? outputSum / callCount : null,
      averagePromptTokens: callCount > 0 ? promptSum / callCount : null,
      cacheHitRatio: cachedDenominator > 0 ? cacheReadSum / cachedDenominator : null,
      averageStepCostCny: callCount > 0 ? totals.costCny / callCount : null,
    },
    lastStep,
    topToolOutputs,
    loop: {
      currentKey: loopCurrent.key,
      currentStreak: loopCurrent.streak,
      currentName: loopCurrent.name,
      currentSeq: loopCurrent.seq,
      maxStreak: loopMax,
      maxName: loopMaxName,
    },
    largeReadWithoutRange,
    cacheStats: {
      readTokens: cacheReadSum,
      missTokens: cacheMissSum,
      writeTokens: cacheWriteSum,
      hitRatio: cachedDenominator > 0 ? cacheReadSum / cachedDenominator : null,
    },
  }
}

/**
 * Transparent prompt-complexity profile. A short answer stays cheap. Plan,
 * chain, audit, research and delegation intents are treated as possible
 * multi-stage work: the base estimate is already higher, and once the turn
 * runs past that base the remaining-call estimate grows geometrically with
 * every excess observed call (chainGrowth ^ excess). The caps keep a runaway
 * estimate finite. This is a heuristic, not a promise of the final bill.
 */
export const COMPLEXITY_PROFILES = Object.freeze({
  simple: Object.freeze({ level: 'simple', expectedCalls: 1, chainGrowth: 1.08, expectedSubagents: 0 }),
  normal: Object.freeze({ level: 'normal', expectedCalls: 2, chainGrowth: 1.09, expectedSubagents: 0 }),
  standard: Object.freeze({ level: 'standard', expectedCalls: 5, chainGrowth: 1.10, expectedSubagents: 0 }),
  complex: Object.freeze({ level: 'complex', expectedCalls: 12, chainGrowth: 1.13, expectedSubagents: 1 }),
  chain: Object.freeze({ level: 'chain', expectedCalls: 24, chainGrowth: 1.18, expectedSubagents: 2 }),
})

/**
 * Classify a user prompt into a forecast profile.
 * @returns {{level: string, expectedCalls: number, chainGrowth: number, expectedSubagents: number, drivers: string[]}}
 */
export function classifyRequest(prompt) {
  const text = String(prompt ?? '').trim().toLowerCase()
  const empty = (level) => ({ ...COMPLEXITY_PROFILES[level], drivers: [] })
  if (text.length === 0) return empty('normal')
  const action = /(сделай|создай|реализуй|разработай|построй|напиши|исправь|почини|отрефактор|перепиши|исследуй|проанализируй|изучи|найди|сравни|проверь|настрой|установи|подключи|спроектируй|сгенерируй|обработай|перенеси|обнови|расширь|добавь|удали|провед|выполни|запусти|пройди|собери|build|create|implement|fix|refactor|research|analy[sz]e|investigate|design|develop|generate|migrate|optimize|integrate|configure|install|update|add|remove|run|perform|conduct|review|audit)/i
  const heavy = /(плагин|приложени|систем|архитектур|проект|рефакторинг|интеграц|автоматизац|plugin|application|system|architecture|migration|integration|pipeline|framework|codebase|кодовой баз|исходник)/i
  const plan = /(план|пошаг|шаг за шагом|этапам|этапы|декомпоз|дорожн|roadmap|step[- ]by[- ]step|breakdown|milestone)/i
  const chain = /(цепочк|многошаг|последовательн|оркестр|конвейер|workflow|multi[- ]?step|orchestrat|\bchain\b|end[- ]to[- ]end|полн(ый|ого) цикл|с нуля|from scratch)/i
  const audit = /(аудит|ревиз|исследован|проанализир|анализ|обслед|диагност|ревью|\breview\b|\bresearch\b|investigat|\baudit\b|inspect|deep dive|разобрать.*(?:проект|систем|код))/i
  const delegation = /(субагент|subagent|делегир|параллельн|несколько агент|команд[аы] агент|agent team|agent-team|spawn agents?|fork agents?|workflow agents?)/i
  const isAction = action.test(text)
  const isHeavy = heavy.test(text)
  const hasPlan = plan.test(text)
  const hasChain = chain.test(text)
  const hasAudit = audit.test(text)
  const hasDelegation = delegation.test(text)
  const long = text.length > 180
  const drivers = []
  if (hasPlan) drivers.push('plan')
  if (hasChain) drivers.push('chain')
  if (hasAudit) drivers.push('audit')
  if (hasDelegation) drivers.push('delegation')
  if (isHeavy) drivers.push('large-scope')
  if (isAction) drivers.push('action')
  if (long) drivers.push('long')

  const chainIntent = hasChain || hasDelegation || (hasPlan && isAction) || (hasAudit && isAction)
  if (chainIntent) {
    const base = COMPLEXITY_PROFILES.chain
    const expectedSubagents = hasDelegation ? 3 : hasAudit ? 2 : hasPlan ? 1 : base.expectedSubagents
    return { ...base, expectedSubagents, drivers }
  }
  if (isHeavy || hasPlan || hasAudit || long || (isAction && drivers.length >= 3)) return { ...COMPLEXITY_PROFILES.complex, drivers }
  if (isAction) return { ...COMPLEXITY_PROFILES.standard, drivers }
  return { ...COMPLEXITY_PROFILES[text.length < 100 ? 'simple' : 'normal'], drivers }
}

/**
 * Build the live forecast of the open (or just submitted, still pending) user
 * request. Returns null when the Session is idle.
 *
 * @param analysis result of analyzeSession.
 * @param contextTokensHint current projected prompt size for the next call, when available.
 * @param now current time in epoch ms.
 */
export function buildForecast({ analysis, contextTokensHint, observedSubagents = 0, maxContextTokens = 1_048_576, now = Date.now() }) {
  const record = analysis.openTurn
  const pending = record === null ? analysis.pendingUsers[analysis.pendingUsers.length - 1] : undefined
  if (record === null && pending === undefined) return null

  const prompt = record !== null
    ? (record.promptText ?? record.userMessages[record.userMessages.length - 1]?.prompt ?? '')
    : pending.prompt
  const actual = record !== null ? copyUsage(record.usage) : copyUsage(emptyUsage())
  const observedCalls = record !== null ? record.calls : 0
  const modelId = normalizeModelId(record?.modelId ?? analysis.lastModelId ?? DEFAULT_MODEL_ID)
  const tariff = tariffAt(modelId, now)
  const complexity = classifyRequest(prompt)
  const averageOutputTokens = analysis.statistics.averageOutputTokens
  // Long-chain profiles keep a conservative output floor even when earlier
  // cheap tool-call replies pulled the session average down.
  const outputFloor = complexity.expectedCalls >= 12 ? 1200 : complexity.expectedCalls >= 5 ? 1000 : 600
  const avgOutput = Math.max(outputFloor, averageOutputTokens ?? 0, 64)
  // Forecast conservatively: the observed cache-hit ratio is capped, and a
  // brand-new session assumes only partial caching instead of near-free input.
  const hitRateCap = complexity.level === 'chain' ? 0.75 : complexity.level === 'complex' ? 0.8 : 0.85
  const hitRate = analysis.statistics.cacheHitRatio === null
    ? hitRateCap
    : Math.max(0, Math.min(hitRateCap, analysis.statistics.cacheHitRatio))

  const promptTokens = record?.promptTokens ?? []
  let growthPerCall = avgOutput * 1.25
  if (promptTokens.length >= 2) {
    const spacing = promptTokens.length - 1
    const observedGrowth = Math.max(0, promptTokens[promptTokens.length - 1] - promptTokens[0]) / spacing
    if (observedGrowth > 0) growthPerCall = Math.max(observedGrowth, avgOutput * 0.5)
  }
  growthPerCall = Math.max(128, growthPerCall)

  let baseInputTokens
  if (typeof contextTokensHint === 'number' && Number.isFinite(contextTokensHint) && contextTokensHint > 0) {
    baseInputTokens = contextTokensHint
  } else if (record?.lastPromptTokens) {
    baseInputTokens = record.lastPromptTokens
  } else if (analysis.statistics.averagePromptTokens) {
    baseInputTokens = analysis.statistics.averagePromptTokens
  } else {
    baseInputTokens = record === null ? Math.max(1024, Math.round(prompt.length / 3) + 8192) : 8192
  }
  baseInputTokens = Math.max(256, Math.round(baseInputTokens))

  let remainingCalls
  let escalationFactor = 1
  if (record !== null) {
    // While the turn is open, the base amount of future work is kept as a
    // floor. Past that base, every excess observed call multiplies the whole
    // remaining-work estimate by chainGrowth.
    const excess = Math.max(0, observedCalls - complexity.expectedCalls)
    escalationFactor = Math.pow(complexity.chainGrowth, excess)
    remainingCalls = Math.max(1, Math.ceil(complexity.expectedCalls * escalationFactor))
  } else {
    remainingCalls = complexity.expectedCalls
  }
  remainingCalls = Math.max(1, Math.min(128, remainingCalls))

  let futureInputTokens = 0
  let futureOutputTokens = 0
  let futureCostCny = 0
  let projectedContext = baseInputTokens
  const contextCeiling = Math.max(baseInputTokens, Number.isFinite(maxContextTokens) ? maxContextTokens : 1_048_576)
  for (let index = 0; index < remainingCalls; index += 1) {
    futureInputTokens += projectedContext
    futureOutputTokens += avgOutput
    const inputCost = projectedContext * ((1 - hitRate) * tariff.cacheMissPerMillion + hitRate * tariff.cacheHitPerMillion) / 1_000_000
    const outputCost = avgOutput * tariff.outputPerMillion / 1_000_000
    futureCostCny += inputCost + outputCost
    // A real Session is bounded by its context window and will compact rather
    // than grow without limit. Do not let the geometric chain estimate invent
    // exponentially large single prompts beyond that ceiling.
    projectedContext = Math.min(contextCeiling, projectedContext + growthPerCall)
  }

  // Before delegated children actually appear, reserve a transparent part of
  // the estimate for potential subagent work. Already observed children reduce
  // this reserve; their real costs are added by the Host aggregation.
  const observedDelegates = Math.max(0, Math.floor(Number(observedSubagents) || 0))
  const expectedDelegates = Math.max(0, complexity.expectedSubagents - observedDelegates)
  const DELEGATE_COST_RATIO = 0.35
  const delegatedCostCny = futureCostCny * DELEGATE_COST_RATIO * expectedDelegates
  const delegatedTokens = (futureInputTokens + futureOutputTokens) * DELEGATE_COST_RATIO * expectedDelegates
  const totalFutureCostCny = futureCostCny + delegatedCostCny
  const totalFutureTokens = futureInputTokens + futureOutputTokens + delegatedTokens
  const totalCostCny = actual.costCny + totalFutureCostCny
  const totalTokens = actual.totalTokens + totalFutureTokens
  return {
    turn: record !== null ? record.turn : null,
    pending: record === null,
    prompt: prompt.length > 280 ? prompt.slice(0, 279) + '…' : prompt,
    startedAt: record !== null ? record.startTime : pending.time,
    modelId,
    modelName: tariff.modelName,
    tariff,
    complexity: complexity.level,
    complexityDrivers: complexity.drivers,
    complexityProfile: {
      level: complexity.level,
      baseExpectedCalls: complexity.expectedCalls,
      chainGrowth: complexity.chainGrowth,
      expectedSubagents: complexity.expectedSubagents,
      observedSubagents: observedDelegates,
      escalationFactor,
    },
    observedCalls,
    expectedTotalCalls: observedCalls + remainingCalls,
    remainingCalls,
    actual,
    future: {
      inputTokens: Math.round(futureInputTokens + delegatedTokens * 0.7),
      outputTokens: Math.round(futureOutputTokens + delegatedTokens * 0.3),
      totalTokens: Math.round(totalFutureTokens),
      costCny: totalFutureCostCny,
      directCostCny: futureCostCny,
      delegatedCostCny,
      delegatedEquivalents: expectedDelegates,
    },
    total: {
      tokens: Math.round(totalTokens),
      costCny: totalCostCny,
      rangeLowCny: actual.costCny + futureCostCny * 0.65,
      rangeHighCny: actual.costCny + totalFutureCostCny * 1.6,
    },
    assumptions: {
      averageOutputTokens: avgOutput,
      cacheHitRatio: hitRate,
      growthPerCall,
      baseInputTokens,
      chainGrowth: complexity.chainGrowth,
      expectedDelegates,
    },
  }
}

/** Newest-first request history for the forecast panel. */
export function requestHistory(analysis) {
  return analysis.turns
    .filter(turn => turn.userMessages.length > 0 || turn.calls > 0)
    .map(turn => ({
      turn: turn.turn,
      prompt: (turn.promptText ?? '(без текста запроса)').slice(0, 240),
      startedAt: turn.startTime,
      endedAt: turn.endTime,
      status: turn.endTime === null ? 'running' : 'completed',
      tokens: turn.usage.totalTokens,
      costCny: turn.usage.costCny,
      calls: turn.calls,
    }))
    .reverse()
}
