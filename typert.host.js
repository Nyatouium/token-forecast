/**
 * Host-face Typert manifest of @local/token-forecast. Hand-written in the
 * generated-manifest shape and registered directly from index.js. Request
 * codecs are strict stand-alone parsers; result codecs are intentionally
 * permissive views over the Host-produced dashboard value.
 */

function strictCodec(typeSymbol, jsonSchema, parse, description) {
  return {
    mode: 'strict',
    typeSymbol,
    ...(description === undefined ? {} : { description }),
    jsonSchema,
    create() { return { parse } },
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

const SESSION_ID_SCHEMA = { type: 'string', minLength: 1 }

const sessionRequest = strictCodec(
  '@local/token-forecast/types#SessionRequest',
  {
    type: 'object',
    properties: { sessionId: { type: 'string', description: 'Session (chat) identity.' } },
    required: ['sessionId'],
    additionalProperties: false,
  },
  (value) => {
    if (!isObject(value)) throw new TypeError('token-forecast: request must be an object')
    if (typeof value.sessionId !== 'string' || value.sessionId.length === 0) throw new TypeError('token-forecast: request.sessionId must be a non-empty string')
    return { sessionId: value.sessionId }
  },
)

const emptyRequest = strictCodec(
  '@local/token-forecast/types#EmptyRequest',
  { type: 'object', properties: {}, additionalProperties: false },
  (value) => {
    if (value === undefined || value === null) return {}
    if (!isObject(value)) throw new TypeError('token-forecast: request must be an object')
    if (Object.keys(value).length > 0) throw new TypeError('token-forecast: request must be empty')
    return {}
  },
)

const SETTINGS_BOOLEANS = [
  'warnIncrease', 'warnExceed', 'useReserve', 'notifyEachRequest', 'notifyContextPressure', 'agentChronology', 'warnPeak',
  'tokenLimitsEnabled', 'readRequireRange', 'smartMode', 'coreMode', 'handoffHeavyRun', 'handoffChecks',
  'smartContextEnabled', 'smartContextReasoning', 'smartContextGoalAnchor', 'adaptiveControllerEnabled',
  'dynamicProfile', 'notifySubagentPeak', 'notifySessionBudget', 'notifyTurnBudget', 'notifyLoop', 'subagentsEnabled',
]
const SETTINGS_NUMBERS = {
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
const SETTINGS_ENUMS = {
  budgetMode: ['off', 'warn', 'stop'],
  compactMode: ['off', 'warn', 'auto'],
  toolOutputMode: ['warn', 'trim'],
  loopPolicy: ['off', 'warn', 'deny'],
  subagentPeakPolicy: ['allow', 'warn', 'deny'],
  handoffLauncher: ['bat', 'ps1', 'cmd'],
  smartModeProfile: ['auto', 'max-savings', 'balanced', 'quality', 'manual'],
  smartContextProfile: ['auto', 'economy', 'work', 'full', 'manual'],
}
const SETTINGS_STRINGS = { heavyCommandPatterns: 5000, checksCommandPatterns: 5000 }
const settingsProperties = {}
for (const key of SETTINGS_BOOLEANS) {
  settingsProperties[key] = { type: 'boolean' }
}
for (const [key, spec] of Object.entries(SETTINGS_NUMBERS)) {
  settingsProperties[key] = { type: spec.integer ? 'integer' : 'number', minimum: spec.min, maximum: spec.max }
}
for (const [key, allowed] of Object.entries(SETTINGS_ENUMS)) {
  settingsProperties[key] = { type: 'string', enum: [...allowed] }
}
for (const [key, maxLength] of Object.entries(SETTINGS_STRINGS)) {
  settingsProperties[key] = { type: 'string', maxLength }
}
const settingsSchema = {
  type: 'object',
  properties: settingsProperties,
  additionalProperties: false,
}

const saveSettingsRequest = strictCodec(
  '@local/token-forecast/types#SaveSettingsRequest',
  {
    type: 'object',
    properties: { settings: settingsSchema },
    required: ['settings'],
    additionalProperties: false,
  },
  (value) => {
    if (!isObject(value) || !isObject(value.settings)) throw new TypeError('token-forecast: request.settings must be an object')
    const settings = value.settings
    for (const key of Object.keys(settings)) {
      if (!Object.hasOwn(settingsProperties, key)) throw new TypeError(`token-forecast: unknown settings field "${key}"`)
    }
    const normalized = {}
    for (const key of SETTINGS_BOOLEANS) {
      if (!Object.hasOwn(settings, key)) continue
      if (typeof settings[key] !== 'boolean') throw new TypeError(`token-forecast: settings.${key} must be a boolean`)
      normalized[key] = settings[key]
    }
    for (const [key, spec] of Object.entries(SETTINGS_NUMBERS)) {
      if (!Object.hasOwn(settings, key)) continue
      if (typeof settings[key] !== 'number' || !Number.isFinite(settings[key]) || settings[key] < spec.min || settings[key] > spec.max
        || (spec.integer && !Number.isInteger(settings[key]))) {
        throw new TypeError(`token-forecast: settings.${key} must be a ${spec.integer ? 'safe integer' : 'finite number'} between ${spec.min} and ${spec.max}`)
      }
      normalized[key] = settings[key]
    }
    for (const [key, allowed] of Object.entries(SETTINGS_ENUMS)) {
      if (!Object.hasOwn(settings, key)) continue
      if (!allowed.includes(settings[key])) throw new TypeError(`token-forecast: settings.${key} must be one of ${allowed.join(', ')}`)
      normalized[key] = settings[key]
    }
    for (const [key, maxLength] of Object.entries(SETTINGS_STRINGS)) {
      if (!Object.hasOwn(settings, key)) continue
      if (typeof settings[key] !== 'string' || settings[key].length > maxLength) throw new TypeError(`token-forecast: settings.${key} must be a string of at most ${maxLength} characters`)
      normalized[key] = settings[key]
    }
    return { settings: normalized }
  },
)

const dismissNoticeRequest = strictCodec(
  '@local/token-forecast/types#DismissNoticeRequest',
  {
    type: 'object',
    properties: {
      sessionId: { type: 'string', description: 'Session (chat) identity.' },
      noticeId: { type: 'string', description: 'Identifier of the in-chat notice to dismiss.' },
    },
    required: ['sessionId', 'noticeId'],
    additionalProperties: false,
  },
  (value) => {
    if (!isObject(value) || typeof value.sessionId !== 'string' || value.sessionId.length === 0) throw new TypeError('token-forecast: request.sessionId must be a non-empty string')
    if (typeof value.noticeId !== 'string' || value.noticeId.length === 0 || value.noticeId.length > 200) throw new TypeError('token-forecast: request.noticeId must be a non-empty string')
    return { sessionId: value.sessionId, noticeId: value.noticeId }
  },
)

const historyRequest = strictCodec(
  '@local/token-forecast/types#HistoryRequest',
  {
    type: 'object',
    properties: {
      sessionId: { type: 'string', description: 'Session (chat) identity.' },
      offset: { type: 'integer', minimum: 0, description: 'Zero-based offset in the newest-first request feed.' },
      limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Page size, at most 100.' },
      anchorTurn: { type: 'integer', minimum: 0, description: 'Optional snapshot anchor: only Turns with number <= anchorTurn belong to this feed snapshot.' },
    },
    required: ['sessionId', 'offset', 'limit'],
    additionalProperties: false,
  },
  (value) => {
    if (!isObject(value) || typeof value.sessionId !== 'string' || value.sessionId.length === 0) throw new TypeError('token-forecast: request.sessionId must be a non-empty string')
    if (!Number.isSafeInteger(value.offset) || value.offset < 0) throw new TypeError('token-forecast: request.offset must be a non-negative integer')
    if (!Number.isSafeInteger(value.limit) || value.limit < 1 || value.limit > 100) throw new TypeError('token-forecast: request.limit must be between 1 and 100')
    if (value.anchorTurn !== undefined && (!Number.isSafeInteger(value.anchorTurn) || value.anchorTurn < 0)) throw new TypeError('token-forecast: request.anchorTurn must be a non-negative integer when present')
    return {
      sessionId: value.sessionId, offset: value.offset, limit: value.limit,
      ...(value.anchorTurn === undefined ? {} : { anchorTurn: value.anchorTurn }),
    }
  },
)

const benchmarkSampleRequest = strictCodec(
  '@local/token-forecast/types#BenchmarkSampleRequest',
  {
    type: 'object',
    properties: {
      sessionId: { type: 'string', minLength: 1 },
      taskKey: { type: 'string', minLength: 1, maxLength: 160 },
      variant: { type: 'string', enum: ['baseline', 'optimized'] },
      qualityScore: { type: 'number', minimum: 1, maximum: 5 },
    },
    required: ['sessionId', 'taskKey', 'variant'],
    additionalProperties: false,
  },
  value => {
    if (!isObject(value) || typeof value.sessionId !== 'string' || !value.sessionId.trim()) throw new TypeError('token-forecast: sessionId is required')
    if (typeof value.taskKey !== 'string' || !value.taskKey.trim() || value.taskKey.length > 160) throw new TypeError('token-forecast: taskKey must be 1..160 characters')
    if (!['baseline', 'optimized'].includes(value.variant)) throw new TypeError('token-forecast: variant must be baseline or optimized')
    if (value.qualityScore !== undefined && (typeof value.qualityScore !== 'number' || !Number.isFinite(value.qualityScore) || value.qualityScore < 1 || value.qualityScore > 5)) throw new TypeError('token-forecast: qualityScore must be between 1 and 5')
    return { sessionId: value.sessionId, taskKey: value.taskKey.trim(), variant: value.variant, ...(value.qualityScore === undefined ? {} : { qualityScore: value.qualityScore }) }
  },
)

const smartContextRequest = strictCodec(
  '@local/token-forecast/types#SmartContextRequest',
  {
    type: 'object',
    properties: {
      sessionId: { type: 'string', description: 'Session (chat) identity.' },
      draft: { type: 'string', description: 'Optional current composer draft to evaluate locally.' },
    },
    required: ['sessionId'],
    additionalProperties: false,
  },
  (value) => {
    if (!isObject(value) || typeof value.sessionId !== 'string' || value.sessionId.length === 0) throw new TypeError('token-forecast: request.sessionId must be a non-empty string')
    if (value.draft !== undefined && (typeof value.draft !== 'string' || value.draft.length > 20000)) throw new TypeError('token-forecast: request.draft must be a string of at most 20000 characters')
    return { sessionId: value.sessionId, ...(value.draft === undefined ? {} : { draft: value.draft }) }
  },
)

const applySmartContextEffortRequest = strictCodec(
  '@local/token-forecast/types#SmartContextApplyRequest',
  {
    type: 'object',
    properties: {
      sessionId: { type: 'string', description: 'Session (chat) identity.' },
      reasoningEffort: { type: 'string', minLength: 1, maxLength: 64, description: 'Exact reasoning effort id from modelController.catalog().' },
    },
    required: ['sessionId', 'reasoningEffort'],
    additionalProperties: false,
  },
  (value) => {
    if (!isObject(value) || typeof value.sessionId !== 'string' || value.sessionId.length === 0) throw new TypeError('token-forecast: request.sessionId must be a non-empty string')
    if (typeof value.reasoningEffort !== 'string' || value.reasoningEffort.length === 0 || value.reasoningEffort.length > 64) throw new TypeError('token-forecast: request.reasoningEffort must be a non-empty string')
    return { sessionId: value.sessionId, reasoningEffort: value.reasoningEffort }
  },
)

const setSmartContextGoalRequest = strictCodec(
  '@local/token-forecast/types#SmartContextGoalRequest',
  {
    type: 'object',
    properties: {
      sessionId: { type: 'string', description: 'Session (chat) identity.' },
      goal: { type: ['string', 'null'], description: 'User goal; null resets it to the latest substantive user message.' },
    },
    required: ['sessionId', 'goal'],
    additionalProperties: false,
  },
  (value) => {
    if (!isObject(value) || typeof value.sessionId !== 'string' || value.sessionId.length === 0) throw new TypeError('token-forecast: request.sessionId must be a non-empty string')
    if (value.goal !== null && (typeof value.goal !== 'string' || value.goal.length > 1000)) throw new TypeError('token-forecast: request.goal must be a string of at most 1000 characters or null')
    return { sessionId: value.sessionId, goal: value.goal }
  },
)

function resultCodec(typeSymbol, schema, description) {
  return strictCodec(typeSymbol, schema, (value) => {
    if (!isObject(value)) throw new TypeError('token-forecast: result must be an object')
    return value
  }, description)
}

const benchmarkResult = resultCodec('@local/token-forecast/types#BenchmarkResult', { type: 'object' }, 'Saved benchmark sample and matched comparison.\n')
const dashboardResult = resultCodec('@local/token-forecast/types#ForecastDashboard', { type: 'object' }, 'Complete finance dashboard for one chat: balance, forecast including subagents, actual spend, history count, notices, chronology.')
const settingsResult = resultCodec('@local/token-forecast/types#SettingsResult', { type: 'object' }, 'Persisted settings.')
const balanceResult = resultCodec('@local/token-forecast/types#BalanceState', { type: 'object' }, 'Latest CNY balance snapshot.')
const clearResult = resultCodec('@local/token-forecast/types#ClearChronologyResult', { type: 'object' }, 'Number of removed chronology entries.')
const dismissResult = resultCodec('@local/token-forecast/types#DismissNoticeResult', { type: 'object' }, 'Acknowledgement of the dismissed notice.')
const historyResult = resultCodec('@local/token-forecast/types#HistoryPage', { type: 'object' }, 'One page of the newest-first request feed.')
const compactResult = resultCodec('@local/token-forecast/types#CompactNowResult', { type: 'object' }, 'Result of an explicit manual compaction through the built-in compaction service.')
const smartModeResult = resultCodec('@local/token-forecast/types#SmartModeResult', { type: 'object' }, 'Settings and the report produced by the spend-based smart preset.')
const smartContextResult = resultCodec('@local/token-forecast/types#SmartContextView', { type: 'object' }, 'Current model, local reasoning-effort recommendation, goal and smart-context status.')
const smartContextApplyResult = resultCodec('@local/token-forecast/types#SmartContextApplyResult', { type: 'object' }, 'Whether the explicit reasoning-effort selection was applied.')
const smartContextGoalResult = resultCodec('@local/token-forecast/types#SmartContextGoalResult', { type: 'object' }, 'Saved or auto-resolved task goal.')
const handoffResult = resultCodec('@local/token-forecast/types#HandoffResult', { type: 'object' }, 'Deterministic memory, paths, prompt and active tasks for a new chat, or the explicit handoff failure.')

function invocation(method, description, codec, result, resultDescription) {
  return {
    id: `@local/token-forecast#tokenForecast/${method}`,
    service: 'tokenForecast',
    namespace: 'tokenForecast',
    method,
    description,
    invocation: { kind: 'direct' },
    parameters: [{ name: 'request', wire: 'request', source: 'json', description: 'method input', codec, strictCodec: codec }],
    result: { ...result, description: resultDescription },
    sourceLocation: { file: 'dsh-token-forecast/index.js', line: 1, column: 1 },
  }
}

const INVOCATIONS = [
  invocation('recordBenchmarkSample', 'Persist actual provider usage for the current session under an explicit task key and baseline/optimized cohort. Does not issue an LLM request.', benchmarkSampleRequest, benchmarkResult, 'Persisted benchmark sample and comparison.'),
  invocation('clearBenchmarkSamples', 'Delete stored benchmark samples after explicit user action.', emptyRequest, benchmarkResult, 'Cleared benchmark sample store.'),
  invocation('getDashboard', 'Read the balance, live forecast including subagents, actual spend, alerts, history count and chronology for one chat. Also records stateful warning escalations and per-request notices.', sessionRequest, dashboardResult, 'Finance dashboard for the requested chat.'),
  invocation('getHistory', 'Read one lazy-loaded page of the newest-first request history, with subagent spend aggregated into each main request.', historyRequest, historyResult, 'A page of request history and the total row count.'),
  invocation('saveSettings', 'Persist plugin settings. Enabling a mode or changing its policy applies the selected automatic preset; manual policies preserve user numbers. All settings remain editable while SmartECO is enabled.', saveSettingsRequest, settingsResult, 'The saved settings.'),
  invocation('refreshBalance', 'Force a fresh DeepSeek account balance query.', emptyRequest, balanceResult, 'The refreshed balance snapshot.'),
  invocation('compactNow', 'Compact the chat history through the built-in compaction service. When the agent is busy the request is queued and runs after the current turn. The standard safe range is tried first; then the answered span and, if needed, every balanced non-system node (including a checkpoint and pending input) is forced.', sessionRequest, compactResult, 'Whether compaction ran, was scheduled, was forced, or why it was unavailable.'),
  invocation('applySmartMode', 'Enable SmartECO with the selected policy. Automatic policies scan local chats for the report and apply their numeric presets (auto uses spend-derived thresholds); manual only enables the mode and preserves every user number.', emptyRequest, smartModeResult, 'Applied settings and the scan or manual-preservation report.'),
  invocation('dismissNotice', 'Close one in-chat forecast notice or warning without changing settings.', dismissNoticeRequest, dismissResult, 'The dismissed notice identity.'),
  invocation('clearChronology', 'Remove the agent-written expense chronology of one chat.', sessionRequest, clearResult, 'How many entries were removed.'),
  invocation('getSmartContext', 'Evaluate the optional composer draft (or the latest substantive user message) locally and return the reasoning-effort recommendation, goal and effect data. No LLM call is made.', smartContextRequest, smartContextResult, 'Smart-context view for one chat.'),
  invocation('applySmartContextEffort', 'Apply an explicit reasoning-effort choice for one chat through DSH sessionController.selectModel. Only the effort changes; the provider and model stay the same.', applySmartContextEffortRequest, smartContextApplyResult, 'Whether the selection was applied.'),
  invocation('setSmartContextGoal', 'Save the user-edited goal or reset it (null) to the latest substantive user message; affects the next optional goal anchor.', setSmartContextGoalRequest, smartContextGoalResult, 'Resolved goal and source.'),
  invocation('previewHandoff', 'Build the deterministic new-chat preview from the latest DSH compaction summary (or last assistant answer), the original user prompt, file paths and every active subagent task. Does not stop anything or call an LLM.', sessionRequest, handoffResult, 'Handoff preview and active-task coverage.'),
  invocation('handoffToNewChat', 'After explicit user confirmation, verify that all active tasks are in the memory, stop active subagents and the current chat, then create a new DSH chat in the same workspace and send the assembled memory as its first prompt. Never runs its own summarizer.', sessionRequest, handoffResult, 'New session identity or a stable handoff failure.'),
]

const SERVICE_DOC = 'Token spending forecast for DeepSeek CNY balances: account balance, holiday-aware peak/off-peak tariff clock, live request forecast, chat warnings and optional agent chronology.'

/** Host-face Typert manifest. */
export const TYPERT = {
  package: '@local/token-forecast',
  face: 'host',
  schemas: [],
  invocations: INVOCATIONS,
  model: {
    services: [
      {
        description: SERVICE_DOC,
        summary: SERVICE_DOC,
        tags: [],
        jsDoc: '/** ' + SERVICE_DOC + ' */',
        key: 'tokenForecast',
        exportName: 'default',
        members: [
          { kind: 'method', name: 'recordBenchmarkSample', signature: '@Remote async recordBenchmarkSample(request: BenchmarkSampleRequest): Promise<BenchmarkResult>', summary: 'Save a measured baseline or optimized benchmark sample.' },
          { kind: 'method', name: 'clearBenchmarkSamples', signature: '@Remote async clearBenchmarkSamples(request: EmptyRequest): Promise<BenchmarkResult>', summary: 'Clear saved benchmark samples.' },
          { kind: 'method', name: 'getDashboard', signature: '@Remote async getDashboard(request: SessionRequest): Promise<ForecastDashboard>', summary: 'Read the forecast dashboard for one chat.' },
          { kind: 'method', name: 'getHistory', signature: '@Remote async getHistory(request: HistoryRequest): Promise<HistoryPage>', summary: 'Read one page of the request history feed.' },
          { kind: 'method', name: 'saveSettings', signature: '@Remote async saveSettings(request: SaveSettingsRequest): Promise<SettingsResult>', summary: 'Persist plugin settings.' },
          { kind: 'method', name: 'refreshBalance', signature: '@Remote async refreshBalance(request: EmptyRequest): Promise<BalanceState>', summary: 'Refresh the DeepSeek balance.' },
          { kind: 'method', name: 'compactNow', signature: '@Remote async compactNow(request: SessionRequest): Promise<CompactNowResult>', summary: 'Compact the chat history through the built-in compaction service.' },
          { kind: 'method', name: 'applySmartMode', signature: '@Remote async applySmartMode(request: EmptyRequest): Promise<SmartModeResult>', summary: 'Apply spend-based limits calculated from every local chat.' },
          { kind: 'method', name: 'dismissNotice', signature: '@Remote async dismissNotice(request: DismissNoticeRequest): Promise<DismissNoticeResult>', summary: 'Dismiss one in-chat notice.' },
          { kind: 'method', name: 'clearChronology', signature: '@Remote async clearChronology(request: SessionRequest): Promise<ClearChronologyResult>', summary: 'Clear the agent-written expense chronology.' },
          { kind: 'method', name: 'getSmartContext', signature: '@Remote async getSmartContext(request: SmartContextRequest): Promise<SmartContextView>', summary: 'Read the local smart-context recommendation for one chat.' },
          { kind: 'method', name: 'applySmartContextEffort', signature: '@Remote async applySmartContextEffort(request: SmartContextApplyRequest): Promise<SmartContextApplyResult>', summary: 'Apply an explicit reasoning-effort selection for one chat.' },
          { kind: 'method', name: 'setSmartContextGoal', signature: '@Remote async setSmartContextGoal(request: SmartContextGoalRequest): Promise<SmartContextGoalResult>', summary: 'Save or reset the smart-context goal for one chat.' },
          { kind: 'method', name: 'previewHandoff', signature: '@Remote async previewHandoff(request: SessionRequest): Promise<HandoffResult>', summary: 'Preview the new-chat memory, paths, prompt and active subagent tasks.' },
          { kind: 'method', name: 'handoffToNewChat', signature: '@Remote async handoffToNewChat(request: SessionRequest): Promise<HandoffResult>', summary: 'Stop active work after user confirmation and continue in a new chat with the verified memory.' },
        ],
        types: [
          { name: 'BenchmarkSampleRequest', declaration: "export interface BenchmarkSampleRequest { readonly sessionId: SessionId; readonly taskKey: string; readonly variant: 'baseline' | 'optimized'; readonly qualityScore?: number; }" },
          { name: 'BenchmarkResult', declaration: 'export interface BenchmarkResult { readonly ok: boolean; readonly sample?: unknown; readonly comparison?: unknown; readonly sampleCount?: number; }' },
          { name: 'SessionRequest', declaration: 'export interface SessionRequest { readonly sessionId: SessionId; }' },
          { name: 'EmptyRequest', declaration: 'export interface EmptyRequest {}' },
          { name: 'DismissNoticeRequest', declaration: 'export interface DismissNoticeRequest { readonly sessionId: SessionId; readonly noticeId: string; }' },
          { name: 'HistoryRequest', declaration: 'export interface HistoryRequest { readonly sessionId: SessionId; readonly offset: number; readonly limit: number; readonly anchorTurn?: number; }' },
          { name: 'HistoryPage', declaration: 'export interface HistoryPage { readonly items: readonly RequestHistoryItem[]; readonly total: number; readonly offset: number; readonly limit: number; readonly hasMore: boolean; readonly anchorTurn: number | null; }' },
          { name: 'CompactNowResult', declaration: 'export interface CompactNowResult { readonly ok: boolean; readonly compacted?: boolean; readonly forced?: boolean; readonly scheduled?: boolean; readonly hostRevision?: number; readonly error?: string; readonly shadowedTokenCount?: number | null; }' },
          { name: 'SmartModeResult', declaration: 'export interface SmartModeResult { readonly settings: Settings; readonly report: Record<string, unknown>; }' },
          { name: 'SmartContextRequest', declaration: 'export interface SmartContextRequest { readonly sessionId: SessionId; readonly draft?: string; }' },
          { name: 'SmartContextApplyRequest', declaration: 'export interface SmartContextApplyRequest { readonly sessionId: SessionId; readonly reasoningEffort: string; }' },
          { name: 'SmartContextGoalRequest', declaration: 'export interface SmartContextGoalRequest { readonly sessionId: SessionId; readonly goal: string | null; }' },
          { name: 'SmartContextSelection', declaration: 'export interface SmartContextSelection { readonly provider: string; readonly model: string; readonly reasoningEffort: string | null; readonly reasoningEffortName: string | null; }' },
          { name: 'SmartContextView', declaration: 'export interface SmartContextView { readonly enabled: boolean; readonly reasoningEnabled: boolean; readonly coreMode: boolean; readonly supported: boolean; readonly current: SmartContextSelection | null; readonly recommendedEffort: { readonly id: string; readonly name: string } | null; readonly reasonCode: string; readonly complexity: string; readonly goal: { readonly text: string; readonly source: string; readonly updatedAt: number }; readonly goalAnchor: boolean; readonly maxInjectionsPerTurn: number; readonly lastAction: Record<string, unknown> | null; readonly lastInjection: Record<string, unknown> | null; readonly effect: Record<string, unknown>; }' },
          { name: 'SmartContextApplyResult', declaration: 'export interface SmartContextApplyResult { readonly ok: boolean; readonly selected?: SmartContextSelection; readonly error?: string; }' },
          { name: 'SmartContextGoalResult', declaration: 'export interface SmartContextGoalResult { readonly ok: boolean; readonly goal?: { readonly text: string; readonly source: string; readonly updatedAt: number }; readonly error?: string; }' },
          { name: 'HandoffResult', declaration: 'export interface HandoffResult { readonly ok: boolean; readonly sessionId?: string; readonly newSessionId?: string; readonly prompt?: string; readonly promptSource?: string; readonly memorySource?: string; readonly paths?: readonly { readonly path: string; readonly source: string }[]; readonly unfinished?: readonly Record<string, unknown>[]; readonly activeCount?: number; readonly uninterruptibleCount?: number; readonly warnings?: readonly string[]; readonly promptPreview?: string; readonly error?: string; readonly detail?: string; readonly stopped?: boolean; }' },
          { name: 'Settings', declaration: 'export interface Settings { readonly warnIncrease: boolean; readonly increaseThresholdCny: number; readonly warnExceed: boolean; readonly useReserve: boolean; readonly reserveCny: number; readonly notifyEachRequest: boolean; readonly notifyContextPressure: boolean; readonly agentChronology: boolean; readonly warnPeak: boolean; readonly budgetMode: \'off\' | \'warn\' | \'stop\'; readonly turnWarnCny: number; readonly turnStopCny: number; readonly sessionWarnCny: number; readonly sessionStopCny: number; readonly tokenLimitsEnabled: boolean; readonly turnStopTokens: number; readonly sessionStopTokens: number; readonly contextWarnRatio: number; readonly contextCompactRatio: number; readonly compactMode: \'off\' | \'warn\' | \'auto\'; readonly toolOutputWarnChars: number; readonly toolOutputMaxChars: number; readonly toolOutputMaxLines: number; readonly toolOutputMode: \'warn\' | \'trim\'; readonly readRequireRange: boolean; readonly loopRepeatThreshold: number; readonly loopPolicy: \'off\' | \'warn\' | \'deny\'; readonly subagentsEnabled: boolean; readonly subagentMaxCalls: number; readonly subagentWarnCny: number; readonly subagentStopCny: number; readonly subagentPeakPolicy: \'allow\' | \'warn\' | \'deny\'; readonly notifySubagentPeak: boolean; readonly notifySessionBudget: boolean; readonly notifyTurnBudget: boolean; readonly notifyLoop: boolean; readonly smartMode: boolean; readonly adaptiveControllerEnabled: boolean; readonly smartModeProfile: \'auto\' | \'max-savings\' | \'balanced\' | \'quality\' | \'manual\'; readonly dynamicProfile: boolean; readonly smartContextProfile: \'auto\' | \'economy\' | \'work\' | \'full\' | \'manual\'; readonly coreMode: boolean; readonly handoffHeavyRun: boolean; readonly handoffChecks: boolean; readonly heavyCommandPatterns: string; readonly checksCommandPatterns: string; readonly handoffLauncher: \'bat\' | \'ps1\' | \'cmd\'; readonly smartContextEnabled: boolean; readonly smartContextReasoning: boolean; readonly smartContextGoalAnchor: boolean; readonly smartContextMaxInjectionsPerTurn: number; }' },
          { name: 'ForecastDashboard', declaration: 'export interface ForecastDashboard { readonly generatedAt: number; readonly sessionId: SessionId; readonly settings: Settings; readonly balance: BalanceState; readonly pricing: Pricing; readonly session: Usage; readonly current: Forecast | null; readonly historyCount: number; readonly subagents: SubagentSummary; readonly increaseAlerts: readonly IncreaseAlert[]; readonly exceedAlert: ExceedAlert | null; readonly notification: RequestNotification | null; readonly tariffClock: TariffClock; readonly peakAlert: PeakAlert | null; readonly control: ControlData; readonly controlAlerts: readonly ControlAlert[]; readonly chronology: ChronologyView; readonly smartContext: SmartContextView | null; readonly benchmark?: unknown; }' },
          { name: 'ControlAlert', declaration: 'export interface ControlAlert { readonly id: string; readonly kind: string; readonly tone: string; readonly data: Record<string, unknown>; }' },
          { name: 'ControlData', declaration: 'export interface ControlData { readonly generatedAt: number; readonly context: Record<string, unknown>; readonly steps: Record<string, unknown>; readonly cache: Record<string, unknown>; readonly topOutputs: readonly Record<string, unknown>[]; readonly loop: Record<string, unknown>; readonly budgets: Record<string, unknown>; readonly subagents: Record<string, unknown>; readonly smart: Record<string, unknown> | null; readonly coreMode: boolean; readonly stopped: Record<string, unknown> | null; readonly handoff: Record<string, unknown> | null; readonly outputs: Record<string, unknown>; readonly alerts: readonly ControlAlert[]; }' },
          { name: 'TariffClock', declaration: 'export interface TariffClock { readonly now: number; readonly band: \'peak\' | \'offpeak\'; readonly isPeak: boolean; readonly holidayName: string | null; readonly isHoliday: boolean; readonly isWeekend: boolean; readonly beijingDate: string; readonly beijingWeekday: number; readonly windowStartAt: number | null; readonly nextChangeAt: number | null; readonly nextBand: \'peak\' | \'offpeak\' | null; readonly schedule: readonly PeakScheduleDay[]; readonly upcomingHolidays: readonly HolidayRange[]; readonly offpeakLocal: { readonly beijing: readonly { readonly from: string; readonly to: string }[]; readonly moscow: readonly { readonly from: string; readonly to: string }[]; }; readonly calendar: HolidayCalendarInfo; }' },
          { name: 'PeakAlert', declaration: 'export interface PeakAlert { readonly id: string; readonly time: number; readonly windowStartAt: number; readonly untilOffpeakAt: number | null; }' },
        ],
      },
    ],
    events: [],
    objects: [],
  },
}

export default TYPERT
