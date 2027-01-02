/**
 * Host half of @local/token-forecast.
 *
 * Reads the signed-in DeepSeek CNY wallet balance, accounts actual token spend
 * from the Session log at official peak/off-peak tariffs, forecasts the open
 * request, records visible alert state, persists settings, and conditionally
 * gives the agent a prompt section + tool for its optional expense chronology.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { TYPERT } from './typert.host.js'
import { analyzeSession, buildForecast, extractText, requestHistory } from './forecast.js'
import {
  BUNDLED_HOLIDAYS, mergeHolidayYears, parseHolidayCn, parseTimorHolidays,
} from './holidays.js'
import {
  DEFAULT_MODEL_ID, buildTariffClock, emptyUsage, normalizeModelId, setHolidayCalendar, tariffAt,
} from './pricing.js'
import { DEFAULT_SETTINGS, SETTINGS_VERSION, migrateLegacySettings, mergeSettingsPatch, normalizeSettings, publicSettings } from './settings.js'
import { ensureDirSync, readJsonSync, resolveDataDir, writeJsonAtomic } from './storage.js'
import { dshCapabilities, resolveDshService } from './dsh-api.js'
import { buildIntegrationDiagnostics } from './integration.js'
import { buildProductionReadiness } from './validation.js'
import { runLiveDshValidation } from './runtime-validation.js'
import { applyEffectiveControls, applyOptimizationGuards, classifyTask, CORE_OUTPUT_FLOOR_CHARS, CORE_OUTPUT_FLOOR_LINES, CORE_OUTPUT_FLOOR_TOKENS, estimateTokensApprox, resolveOptimizationPolicy, selectToolExcerpt, evaluateCompactionEconomics } from './optimizer.js'
import { createAdaptiveState, evaluateAdaptiveController, summarizeAdaptiveState } from './adaptive-controller.js'
import { summarizeUsage, cacheMetrics, usageRecordsFromTurns, createBenchmarkSample, compareBenchmarkSamples } from './benchmark.js'
import { appendControllerDecision, buildTurnTelemetrySnapshot, deriveFeedbackSignals, qualityFeedbackFromBenchmarkPair } from './telemetry-feedback.js'
import { applyPolicyPresets, normalizeSmartManualOverrides, SMART_CONTROL_FIELDS, SMART_NUMERIC_FIELDS, SUBAGENT_CONTROL_FIELDS, trackSmartManualOverrides } from './mode-policies.js'
import { UsageIndex } from './usage-index.js'
import { buildHandoffPreview, includesActiveChildren } from './handoff.js'
import { deriveSmartAutoModes } from './smart-auto.js'

const BALANCE_TTL_MS = 30_000
const BALANCE_FAILED_TTL_MS = 5_000
const ALERT_STEP_CNY = 0.01
const SESSION_FILE_NAMES = new Set(['session.v4.jsonl.zstd', 'session.v4.jsonl'])
const COMPACTION_HOST_REVISION = 1
// Dynamic SmartECO thresholds: debounce and minimum intervals to keep the Host
// event loop and disk free from repeated full-history scans.
const DYNAMIC_DEBOUNCE_MS = 8000
const DYNAMIC_MIN_INTERVAL_MS = 60_000
const DYNAMIC_STARTUP_DELAY_MS = 3000
const HEAVY_COMMAND_PATTERNS = Object.freeze([
  /\bdotnet\s+(build|publish|pack|msbuild)\b/i,
  /\bmsbuild\b/i,
  /\bcmake\s+--build\b/i,
  /\bcargo\s+(?:build|package|install)\b/i,
  /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?build\b/i,
  /\b(?:vite|webpack|rollup|parcel|esbuild|swc|next|nuxt|astro|electron-builder|turbo|nx)\s+(?:build|bundle|export)\b/i,
  /\bgradlew?(?:\.bat)?\s+(?:assemble\S*|build|bundle|jar|installDist|distZip|shadowJar|publish|run)\b/i,
  /\bgradlew?(?:\.bat)?\s*$/i,
  /\bmvnw?\s+(?:package|install|deploy|site)\b/i,
  /\b(?:go\s+build|go\s+install|rustc)\b/i,
  /\b(?:ninja|scons)\b(?!\s+(?:test|check)\b)/i,
  /\bmake(?:\.exe)?\b(?!\s+(?:test|check|lint|verify|clean|distclean|--version|--help|-n)\b)/i,
  /\b(?:xcodebuild|bazel\s+build|buck2\s+build|meson\s+compile|wasm-pack\s+build|trunk\s+build|tauri\s+build)\b(?!.*\btest\b)/i,
  /\b(?:docker|podman|buildah)\s+(?:build|buildx|compose\s+build)\b/i,
  /\btsc\b(?![^\n;|&]*(?:--noEmit|--version|--help))/i,
  /\bgodot\b.*--export/i,
  /\bunity(?:\.exe)?\b.*(?:batchmode|buildtarget|executemethod)/i,
  /\bblender\b/i,
  /\bffmpeg\b/i,
])
const CHECK_COMMAND_PATTERNS = Object.freeze([
  /\bdotnet\s+test\b/i,
  /\b(?:pytest|tox|nox|vitest|jest|mocha|ava|phpunit|rspec|ctest)\b/i,
  /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:tests?|test:\S*|lint(?::\S*)?|typecheck|type-check|check(?::\S*)?|verify|e2e|coverage)\b/i,
  /\b(?:go\s+test|go\s+vet|cargo\s+test|cargo\s+check|cargo\s+clippy|cargo\s+fmt\s+--check)\b/i,
  /\b(?:npm|pnpm|yarn)\s+audit\b/i,
  /\b(?:eslint|tslint|stylelint|biome|ruff|golangci-lint|mypy|pyright|flake8|shellcheck|markdownlint|htmlhint)\b/i,
  /\b(?:prettier|black|isort|gofmt|dotnet\s+format)\b.*--check\b/i,
  /\btsc\b.*--noEmit\b/i,
  /\b(?:gradlew?(?:\.bat)?|gradle)\s+(?:test|check|lint|validate)\b/i,
  /\b(?:mvn|mvnw)\s+(?:test|verify|check)\b/i,
  /\b(?:make|ninja)\s+(?:test|check|lint|verify)\b/i,
  /\b(?:bazel|buck2)\s+test\b/i,
  /\bxcodebuild\b.*\btest\b/i,
  /\b(?:playwright|cypress)\s+(?:test|run)\b/i,
])
const HEAVY_SCRIPT_NAME = /(?:^|[:_-])(?:build|rebuild|bundle|dist|compile|render|export|release|assemble|package|publish)(?:[:_-]|$)/i
const CHECK_SCRIPT_NAME = /(?:^|[:_-])(?:test|tests|testing|lint|lints|check|checks|verify|typecheck|type-check|spec|specs|e2e|coverage)(?:[:_-]|$)/i
const SHELL_TOOLS = new Set(['pwsh', 'bash', 'run_code', 'terminal_open', 'terminal_send', 'terminal_create', 'terminal_write'])

/** Split a shell/PowerShell command line into separate statements. */
function splitShellSegments(command) {
  const text = String(command ?? '')
  const segments = []
  let current = ''
  let quote = null
  const push = () => {
    const trimmed = current.trim()
    if (trimmed.length > 0) segments.push(trimmed)
    current = ''
  }
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quote !== null) {
      current += char
      if (char === quote) {
        if (quote === "'" && text[index + 1] === "'") {
          current += text[++index]
        } else {
          quote = null
        }
      }
      continue
    }
    if (char === '"' || char === "'" || char === '`') { quote = char; current += char; continue }
    if (char === '\n' || char === '\r' || char === ';') { push(); continue }
    if ((char === '&' && text[index + 1] === '&') || (char === '|' && text[index + 1] === '|')) {
      push()
      index += 1
      continue
    }
    if (char === '|') { push(); continue }
    // 2>&1 and similar redirections are not command separators.
    if (char === '&' && text[index - 1] !== '>') { push(); continue }
    current += char
  }
  push()
  return segments
}

/** Split one shell statement into unquoted tokens. */
function shellTokens(segment) {
  const tokens = []
  let current = ''
  let quote = null
  let quoted = false
  const flush = () => {
    if (current.length > 0 || quoted) tokens.push(current)
    current = ''
    quoted = false
  }
  for (const char of String(segment ?? '')) {
    if (quote !== null) {
      if (char === quote) quote = null
      else current += char
    } else if (char === '"' || char === "'" || char === '`') {
      quote = char
      quoted = true
    } else if (/\s/.test(char)) {
      flush()
    } else {
      current += char
    }
  }
  flush()
  return tokens
}

function commandName(token) {
  return basename(String(token ?? '')).toLowerCase().replace(/\.(?:cmd|exe|bat|ps1)$/, '')
}

/** Strip common wrappers so a package script behind cmd/powershell/npx is seen. */
function unwrapCommandTokens(input) {
  let tokens = input.slice()
  for (let guard = 0; guard < 8; guard += 1) {
    while (tokens.length > 0 && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[0]) || /^\$env:[^=]+=/i.test(tokens[0]))) {
      tokens.shift()
    }
    if (tokens.length === 0) break
    const first = commandName(tokens[0])
    if (first === '&' || first === '.' || first === 'sudo' || first === 'time' || first === 'command' || first === 'exec') {
      tokens.shift()
      continue
    }
    if (first === 'env') {
      tokens.shift()
      while (tokens.length > 0 && tokens[0].includes('=')) tokens.shift()
      continue
    }
    if (first === 'cmd') {
      const index = tokens.findIndex(token => /^\/[ck]$/i.test(token))
      if (index >= 0) { tokens = shellTokens(tokens.slice(index + 1).join(' ')); continue }
      break
    }
    if (first === 'powershell' || first === 'pwsh') {
      const index = tokens.findIndex(token => /^-(?:command|c)$/i.test(token))
      if (index >= 0) { tokens = shellTokens(tokens.slice(index + 1).join(' ')); continue }
      break
    }
    if (first === 'npx' || first === 'pnpx' || first === 'bunx') {
      tokens.shift()
      while (tokens.length > 0 && tokens[0].startsWith('-')) {
        const flag = tokens.shift()
        if (flag === '--package' || flag === '-p' || flag === '--call') tokens.shift()
      }
      continue
    }
    if (['npm', 'pnpm', 'yarn', 'bun'].includes(first) && (tokens[1] === 'exec' || tokens[1] === 'dlx')) {
      const separator = tokens.indexOf('--')
      tokens = separator >= 0 ? tokens.slice(separator + 1) : tokens.slice(2)
      continue
    }
    break
  }
  return tokens
}

function parseCd(tokens) {
  if (!Array.isArray(tokens) || tokens.length < 2) return null
  const first = String(tokens[0]).toLowerCase()
  if (!['cd', 'chdir', 'set-location', 'sl'].includes(first)) return null
  for (let index = 1; index < tokens.length; index += 1) {
    const token = String(tokens[index])
    if (token.startsWith('-') || /^\/[a-z]$/i.test(token)) continue
    return token
  }
  return null
}

/** Package-manager script invocation: npm/pnpm/yarn/bun run, aliases, direct pnpm/yarn scripts. */
function packageRunOf(tokens) {
  if (!Array.isArray(tokens) || tokens.length === 0) return null
  const manager = commandName(tokens[0])
  if (!['npm', 'pnpm', 'yarn', 'bun'].includes(manager)) return null
  let index = 1
  let dir = null
  while (index < tokens.length && String(tokens[index]).startsWith('-')) {
    const flag = tokens[index]
    if (flag === '--prefix' || flag === '-C') {
      dir = tokens[index + 1] ?? null
      index += 2
      continue
    }
    if (flag.startsWith('--prefix=')) { dir = flag.slice('--prefix='.length); index += 1; continue }
    index += 1
  }
  let action = tokens[index]
  if (action === undefined) return null
  if (action === 'run' || action === 'run-script') {
    index += 1
    while (index < tokens.length && String(tokens[index]).startsWith('-')) index += 1
    return tokens[index] === undefined ? null : { manager, script: String(tokens[index]), dir }
  }
  if (manager === 'npm') {
    if (['test', 'start', 'restart', 'stop'].includes(action)) return { manager, script: action, dir }
    return null
  }
  const builtin = new Set([
    'install', 'i', 'add', 'remove', 'rm', 'update', 'upgrade', 'exec', 'dlx', 'audit', 'init', 'create',
    'publish', 'pack', 'config', 'cache', 'store', 'why', 'list', 'ls', 'login', 'logout', 'link', 'unlink',
    'help', '--version', '-v', 'test', 'start', 'build',
  ])
  if (builtin.has(action)) return null
  return { manager, script: String(action), dir }
}

function percentileSorted(sorted, ratio) {
  if (!Array.isArray(sorted) || sorted.length === 0) return null
  const position = (sorted.length - 1) * ratio
  const lower = Math.floor(position)
  const fraction = position - lower
  const high = sorted[Math.min(sorted.length - 1, lower + 1)]
  return sorted[lower] + (high - sorted[lower]) * fraction
}

/** Round to a human-friendly threshold preserving the magnitude (1.229 → 1.2). */
function niceThreshold(value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return 0
  const magnitude = 10 ** Math.floor(Math.log10(number))
  const fraction = number / magnitude
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  let best = steps[0]
  let bestDistance = Infinity
  for (const step of steps) {
    const distance = Math.abs(Math.log(step / fraction))
    if (distance < bestDistance) { best = step; bestDistance = distance }
  }
  return Math.round(best * magnitude * 10000) / 10000
}

function releaseObservation(observation) {
  try {
    if (typeof observation?.[Symbol.asyncDispose] === 'function') return Promise.resolve(observation[Symbol.asyncDispose]()).catch(() => undefined)
    if (typeof observation?.[Symbol.dispose] === 'function') observation[Symbol.dispose]()
  } catch { /* read observation */ }
  return undefined
}

/** Own events of one session, without a copied fork prefix. */
function recordsAfterInheritedPrefix(records) {
  if (!Array.isArray(records)) return []
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index]
    if (record?.type === 'session/end-seed' && record.data?.inherited === true) return records.slice(index + 1)
  }
  return records
}

const USAGE_FIELDS = ['uncachedInputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'outputTokens', 'reasoningTokens', 'inputTokens', 'totalTokens', 'costCny', 'calls']

function addUsageRecord(target, source) {
  for (const field of USAGE_FIELDS) {
    const value = source?.[field]
    if (typeof value === 'number' && Number.isFinite(value)) target[field] += value
  }
  return target
}

function cloneUsage(source) {
  const result = emptyUsage()
  return addUsageRecord(result, source)
}

/**
 * Attribute one child Turn to the main-chat Turn active when the child work
 * started. Work resumed in a gap after a closed main Turn is background work:
 * it is still included in the session total and in a live background forecast,
 * but it never mutates an already completed request row retroactively.
 */
function mainTurnForChildStart(mainTurns, childStartTime) {
  if (!Array.isArray(mainTurns) || mainTurns.length === 0) return null
  for (let index = mainTurns.length - 1; index >= 0; index -= 1) {
    const turn = mainTurns[index]
    if (turn.startTime <= childStartTime && (turn.endTime === null || childStartTime <= turn.endTime)) return turn.turn
  }
  return null
}

function describeSubagentEntry(entry) {
  return {
    id: entry.id,
    parentId: entry.parentId,
    depth: entry.depth,
    name: entry.name ?? entry.label ?? entry.id,
    label: entry.label ?? null,
    mode: entry.mode ?? (entry.kind === 'diagnostic' ? 'diagnostic' : 'unknown'),
    createdAt: entry.createdAt ?? null,
    active: entry.activity === 'running',
  }
}

/**
 * Merge the main-chat forecast with observed descendant spending.
 * - completed/in-progress child Turns attributed to the current main Turn are part of actual spend;
 * - future work of currently running children is added to the remaining estimate;
 * - a still-running background child that started in an earlier request contributes its full
 *   remaining estimate, so the user sees the money that is still being spent;
 * - when the main chat is idle but children keep working, a synthetic background forecast is shown.
 */
function combineForecast(mainForecast, aggregation, mainAnalysis, tariff, now) {
  const active = aggregation.activeForecasts
  if (mainForecast === null && active.length === 0) return null

  if (mainForecast === null) {
    const actual = emptyUsage()
    let futureCostCny = 0
    let futureDirectCostCny = 0
    let futureTokens = 0
    let futureInputTokens = 0
    let futureOutputTokens = 0
    let observedCalls = 0
    let expectedTotalCalls = 0
    let remainingCalls = 0
    for (const item of active) {
      const child = item.forecast
      addUsageRecord(actual, child.actual)
      futureCostCny += child.future.costCny
      futureDirectCostCny += child.future.directCostCny ?? child.future.costCny
      futureTokens += child.future.totalTokens
      futureInputTokens += child.future.inputTokens
      futureOutputTokens += child.future.outputTokens
      observedCalls += child.observedCalls
      expectedTotalCalls += child.expectedTotalCalls
      remainingCalls += child.remainingCalls
    }
    const first = active[0].forecast
    const totalCostCny = actual.costCny + futureCostCny
    return {
      turn: null,
      pending: false,
      background: true,
      prompt: first.prompt,
      startedAt: Math.min(...active.map(item => item.forecast.startedAt)),
      modelId: mainAnalysis.lastModelId,
      modelName: tariff.modelName,
      tariff,
      complexity: 'background',
      complexityDrivers: ['subagents'],
      complexityProfile: { level: 'background', baseExpectedCalls: 0, chainGrowth: 1, expectedSubagents: active.length, observedSubagents: active.length, escalationFactor: 1 },
      observedCalls,
      expectedTotalCalls,
      remainingCalls,
      actual,
      future: {
        inputTokens: Math.round(futureInputTokens),
        outputTokens: Math.round(futureOutputTokens),
        totalTokens: Math.round(futureTokens),
        costCny: futureCostCny,
        directCostCny: futureDirectCostCny,
        delegatedCostCny: Math.max(0, futureCostCny - futureDirectCostCny),
        delegatedEquivalents: 0,
      },
      total: {
        tokens: Math.round(actual.totalTokens + futureTokens),
        costCny: totalCostCny,
        rangeLowCny: actual.costCny + futureDirectCostCny * 0.65,
        rangeHighCny: actual.costCny + futureCostCny * 1.6,
      },
      assumptions: first.assumptions,
      subagents: {
        activeForecasts: active.length,
        activeForecastCny: futureCostCny,
        activeActualCny: actual.costCny,
        attributedCurrentActualCny: 0,
      },
    }
  }

  const currentTurn = mainForecast.turn
  const currentChildUsage = currentTurn !== null ? aggregation.attributed.get(currentTurn) : undefined
  const actual = cloneUsage(mainForecast.actual)
  if (currentChildUsage !== undefined) addUsageRecord(actual, currentChildUsage)
  let futureCostCny = mainForecast.future.costCny
  let futureDirectCostCny = mainForecast.future.directCostCny ?? mainForecast.future.costCny
  let futureTokens = mainForecast.future.totalTokens
  let futureInputTokens = mainForecast.future.inputTokens
  let futureOutputTokens = mainForecast.future.outputTokens
  let observedCalls = mainForecast.observedCalls
  let expectedTotalCalls = mainForecast.expectedTotalCalls
  let remainingCalls = mainForecast.remainingCalls
  let activeForecastCny = 0
  let activeActualCny = 0
  let backgroundIncludedCny = 0
  for (const item of active) {
    const child = item.forecast
    const attributedToCurrent = currentTurn !== null && item.attributedTurn === currentTurn
    if (!attributedToCurrent) {
      // Its actual spend is still in progress for an earlier/background task;
      // include both the accrued and the remaining part in today's outlook.
      addUsageRecord(actual, child.actual)
      activeActualCny += child.actual.costCny
      backgroundIncludedCny += child.total.costCny
    } else {
      activeActualCny += child.actual.costCny
    }
    futureCostCny += child.future.costCny
    futureDirectCostCny += child.future.directCostCny ?? child.future.costCny
    futureTokens += child.future.totalTokens
    futureInputTokens += child.future.inputTokens
    futureOutputTokens += child.future.outputTokens
    observedCalls += child.observedCalls
    expectedTotalCalls += child.expectedTotalCalls
    remainingCalls += child.remainingCalls
    activeForecastCny += child.future.costCny
  }
  const totalCostCny = actual.costCny + futureCostCny
  return {
    ...mainForecast,
    background: false,
    complexityProfile: { ...mainForecast.complexityProfile },
    observedCalls,
    expectedTotalCalls,
    remainingCalls,
    actual,
    future: {
      ...mainForecast.future,
      inputTokens: Math.round(futureInputTokens),
      outputTokens: Math.round(futureOutputTokens),
      totalTokens: Math.round(futureTokens),
      costCny: futureCostCny,
      directCostCny: futureDirectCostCny,
      delegatedCostCny: Math.max(0, futureCostCny - futureDirectCostCny),
    },
    total: {
      tokens: Math.round(actual.totalTokens + futureTokens),
      costCny: totalCostCny,
      rangeLowCny: actual.costCny + futureDirectCostCny * 0.65,
      rangeHighCny: actual.costCny + futureCostCny * 1.6,
    },
    subagents: {
      activeForecasts: active.length,
      activeForecastCny,
      activeActualCny,
      attributedCurrentActualCny: currentChildUsage?.costCny ?? 0,
      backgroundIncludedCny,
    },
  }
}

export default class TokenForecastController extends TypertRemoteService {
  static inject = ['sessions', 'sessionQuery', 'deepseekAccount', 'tokenMeter', 'typert', 'tools', 'systemPrompt']

  /** Resolve an optional DSH service through the single adapter boundary. */
  dshService(name) {
    return resolveDshService(this.ctx, name)
  }

  /** Which DSH host capabilities are available right now. */
  dshCapabilities() {
    return dshCapabilities(this.ctx)
  }

  constructor(ctx) {
    super(ctx, 'tokenForecast')
    this.startedAt = Date.now()
    this.dataDir = resolveDataDir()
    ensureDirSync(this.dataDir)
    this.settingsFile = join(this.dataDir, 'settings.json')
    this.chronologyFile = join(this.dataDir, 'chronology.json')
    this.benchmarkFile = join(this.dataDir, 'benchmark-samples.json')
    this.controllerHistoryFile = join(this.dataDir, 'controller-decisions.json')
    const storedControllerHistory = readJsonSync(this.controllerHistoryFile, null)
    this.controllerHistory = Array.isArray(storedControllerHistory?.decisions) ? storedControllerHistory.decisions.slice(-500) : []
    const storedBenchmark = readJsonSync(this.benchmarkFile, null)
    this.benchmarkStorageLoaded = storedBenchmark !== null && Array.isArray(storedBenchmark?.samples)
    this.runtimeValidationPromise = null
    this.benchmarkSamples = Array.isArray(storedBenchmark?.samples) ? storedBenchmark.samples.filter(row => row && typeof row === 'object') : []

    const storedSettingsFile = readJsonSync(this.settingsFile, null)
    const storedSettings = storedSettingsFile?.settings ?? storedSettingsFile ?? {}
    const storedSettingsVersion = storedSettingsFile !== null && typeof storedSettingsFile === 'object'
      && Number.isFinite(Number(storedSettingsFile.version)) ? Number(storedSettingsFile.version) : 1
    this.settings = normalizeSettings(storedSettings, true)
    this.adaptiveControllerSessions = new Map()
    this.adaptiveSafetyLocks = new Set()
    this.migrateSettingsOnStart = storedSettingsFile !== null && storedSettingsVersion < SETTINGS_VERSION
    if (this.migrateSettingsOnStart) this.settings = migrateLegacySettings(storedSettings, this.settings)
    this.smartReportFile = join(this.dataDir, 'smart.json')
    const storedSmartReport = readJsonSync(this.smartReportFile, null)
    this.smartReport = storedSmartReport !== null && typeof storedSmartReport === 'object'
      && Number.isFinite(storedSmartReport.appliedAt) ? storedSmartReport : null
    this.smartOverridesFile = join(this.dataDir, 'smart-overrides.json')
    const storedSmartOverrides = readJsonSync(this.smartOverridesFile, null)
    const storedOverrideFields = normalizeSmartManualOverrides(storedSmartOverrides?.fields)
    if (this.settings.smartMode === true) {
      const locked = new Set(storedOverrideFields)
      if (this.settings.subagentsEnabled === false) {
        for (const key of SUBAGENT_CONTROL_FIELDS) locked.add(key)
      }
      this.smartManualOverrides = normalizeSmartManualOverrides(locked)
    } else {
      this.smartManualOverrides = []
    }
    this.smartContextFile = join(this.dataDir, 'smart-context.json')
    const storedSmartContext = readJsonSync(this.smartContextFile, null)
    this.smartContextSessions = new Map()
    if (storedSmartContext !== null && typeof storedSmartContext === 'object'
      && storedSmartContext.sessions !== null && typeof storedSmartContext.sessions === 'object') {
      for (const [sessionId, record] of Object.entries(storedSmartContext.sessions)) {
        if (record !== null && typeof record === 'object') this.smartContextSessions.set(sessionId, record)
      }
    }
    this.smartContextInjections = new Map()
    this.smartContextCatalogCache = { at: 0, value: null }
    const storedChronology = readJsonSync(this.chronologyFile, null)
    this.chronology = new Map()
    if (storedChronology !== null && typeof storedChronology === 'object') {
      for (const [sessionId, entries] of Object.entries(storedChronology.sessions ?? storedChronology)) {
        if (Array.isArray(entries)) this.chronology.set(sessionId, entries.filter(entry => entry && typeof entry === 'object'))
      }
    }

    this.holidayFile = join(this.dataDir, 'holidays.json')
    this.holidayCalendar = mergeHolidayYears(BUNDLED_HOLIDAYS)
    this.holidayMeta = { source: 'bundled', fetchedAt: null, checkedAt: null, error: null }
    const storedHolidays = readJsonSync(this.holidayFile, null)
    if (storedHolidays !== null && typeof storedHolidays === 'object' && storedHolidays.years !== null && typeof storedHolidays.years === 'object') {
      this.holidayCalendar = mergeHolidayYears(this.holidayCalendar, storedHolidays.years)
      this.holidayMeta = {
        source: 'cache',
        fetchedAt: typeof storedHolidays.fetchedAt === 'number' && Number.isFinite(storedHolidays.fetchedAt) ? storedHolidays.fetchedAt : null,
        checkedAt: typeof storedHolidays.checkedAt === 'number' && Number.isFinite(storedHolidays.checkedAt) ? storedHolidays.checkedAt : null,
        error: null,
      }
    }
    setHolidayCalendar(this.holidayCalendar)
    this.holidayRefresh = null
    this.holidayTimer = null

    this.balance = {
      status: 'idle', totalCny: null, rechargeCny: null, bonusCny: null, updatedAt: null, error: null,
    }
    this.balanceInFlight = null
    this.analysisCache = new Map()
    this.subagentAnalysisCache = new Map()
    this.trackers = new Map()
    this.outputStats = new Map()
    this.usageIndex = new UsageIndex(this.sessionsDirectory())
    this.usageEventSeq = 0
    this.dynamicRecalcTimer = null
    this.dynamicRecalcAt = 0
    this.dynamicRecalcPromise = null
    this.dynamicRecalcInFlight = false
    this.stopNotices = new Map()
    this.handoffNotices = new Map()
    this.pendingChecks = new Map()
    this.lastControl = new Map()
    this.autoCompactState = new Map()
    this.pendingManualCompactions = new Set()
    this.manualCompactionRetries = new Map()
    this.handoffInFlight = new Set()
    this.compactionService = null
    this.recordCompactionDebug(undefined, {
      phase: 'startup',
      hostRevision: COMPACTION_HOST_REVISION,
      injectedCompaction: this.compactionService !== null,
      compactionRegistry: this.compactionRegistrySnapshot(),
    })
    this.handoffPromptDisposers = []
    this.outputsDir = join(this.dataDir, 'outputs')
    ensureDirSync(this.outputsDir)
    this.featureDisposers = []
    this.writeQueue = Promise.resolve()
    this.disposed = false
    if (this.migrateSettingsOnStart) {
      this.persistSettings().catch(() => undefined)
    }

    ctx.effect(() => ctx.typert.register(TYPERT), 'token-forecast: typert manifest')
    ctx.effect(() => () => {
      this.disposed = true
      if (this.dynamicRecalcTimer !== null) {
        clearTimeout(this.dynamicRecalcTimer)
        this.dynamicRecalcTimer = null
      }
      this.pendingManualCompactions.clear()
      for (const timer of this.manualCompactionRetries.values()) clearTimeout(timer)
      this.manualCompactionRetries.clear()
      this.disposeChronologyFeature()
      this.disposeHandoffPrompt()
      if (this.holidayTimer !== null) {
        clearInterval(this.holidayTimer)
        this.holidayTimer = null
      }
    }, 'token-forecast: lifecycle')
    ctx.on('tools/post-execute', async (exec, result, next) => {
      const decision = await next()
      this.noteUsageEvent()
      return this.postProcessToolResult(exec, result, decision)
    })
    ctx.on('agent/pre-step', async ({ agent, messages, turn, step }, next) => {
      const sessionId = agent?.id
      const live = typeof sessionId === 'string' ? this.ctx.sessions.get(sessionId) : undefined
      if (live !== undefined) {
        const depth = Number.isSafeInteger(live.header?.delegationDepth) ? live.header.delegationDepth : 0
        const decision = await this.enforcePreStep(agent, live, depth)
        if (decision !== null) return decision
        try { await this.maybeInjectSmartContext(agent, live, depth, turn, step, messages) } catch { /* smart context is best-effort */ }
      }
      return next()
    })
    this.usageTimer = setInterval(() => {
      if (this.usageEventSeq === 0) return
      if (this.dynamicThresholdsWhyNot() !== null) return
      if (Date.now() - this.dynamicRecalcAt >= DYNAMIC_MIN_INTERVAL_MS && this.dynamicRecalcTimer === null) {
        this.scheduleDynamicRecalc(DYNAMIC_DEBOUNCE_MS)
      }
    }, 30_000)
    if (typeof this.usageTimer.unref === 'function') this.usageTimer.unref()
    ctx.on('agent/status', ({ agent, status }) => {
      if (status === 'idle') {
        this.cleanupSmartContextPending(agent)
        this.noteUsageEvent()
        void this.handleAgentIdle(agent)
      }
    })
    // Resolve the optional compaction service through Cordis injection instead
    // of relying on an un-injected ctx.get() lookup. The callback runs as soon
    // as the service is active and does not block the rest of the plugin.
    if (typeof ctx.inject === 'function') {
      ctx.inject(['compaction'], (scope) => {
        this.compactionService = scope.compaction
        this.recordCompactionDebug(undefined, {
          phase: 'compaction-injected',
          compactNow: typeof scope.compaction?.compactNow === 'function',
          compactRange: typeof scope.compaction?.compactRange === 'function',
          routedBudgets: typeof scope.compaction?.routedBudgets === 'function',
        })
      })
    }
    ctx.tools.guard(exec => this.guardToolCall(exec))
    this.syncChronologyFeature()
    this.syncHandoffPrompt()
    void this.refreshHolidayCalendar()
    this.holidayTimer = setInterval(() => { void this.refreshHolidayCalendar() }, 6 * 60 * 60 * 1000)
    if (typeof this.holidayTimer.unref === 'function') this.holidayTimer.unref()
    this.scheduleDynamicRecalc(DYNAMIC_STARTUP_DELAY_MS)
  }

  /* ----------------------------- tool guards ----------------------------- */

  /**
   * Soft read guard: large files should be read with offset/limit so one
   * tool result does not balloon the model context. Other tools are untouched.
   */
  guardToolCall(exec) {
    if (this.disposed || exec === null || typeof exec !== 'object') return undefined
    const settings = applyEffectiveControls(this.settings)
    const name = typeof exec.name === 'string' ? exec.name : ''
    const sessionId = typeof exec.agent?.id === 'string' && exec.agent.id.length > 0 ? exec.agent.id : 'unknown'
    const analysis = sessionId !== 'unknown' ? this.analysisSync(sessionId) : undefined
    const live = sessionId !== 'unknown' ? this.ctx.sessions.get(sessionId) : undefined
    const depth = Number.isSafeInteger(live?.header?.delegationDepth) ? live.header.delegationDepth : 0

    // Handoff: intercept unsafe/heavy shell commands before they run and give
    // the user a ready launcher. System prompt explains the same rule; guard
    // is the hard enforcement and always wins over model attempts to bypass.
    if (this.isShellToolName(name)) {
      const command = this.commandTextOf(exec)
      if (command.length > 0) {
        const cwd = this.workingDirFor(exec, sessionId)
        if (settings.handoffHeavyRun === true && this.isHeavyCommand(command, cwd)) {
          try {
            const files = this.writeHandoffLauncher('build', [command], cwd)
            this.recordHandoff(sessionId, 'build', files, [command])
            return `token-forecast: тяжёлая сборка/рендер не запущена. Готовый лаунчер: ${files.launcherPath} (лог: ${files.logPath}). Не запускайте его сами и не повторяйте команду/не обходите запрет. Сообщите пользователю путь, попросите запустить вручную и завершите ход.`
          } catch (error) {
            return `token-forecast: тяжёлая сборка/рендер заблокирована, но не удалось создать лаунчер: ${String(error?.message ?? error)}. Сообщите пользователю об ошибке и завершите ход.`
          }
        }
        if (settings.handoffChecks === true && this.isCheckCommand(command, cwd)) {
          try {
            const files = this.writeChecksBatch(sessionId, command, cwd, analysis)
            this.recordHandoff(sessionId, 'checks', files, null)
            return `token-forecast: проверки не запущены. Готовый лаунчер: ${files.launcherPath} (лог: ${files.logPath}, сводка: ${files.summaryPath}). Не запускайте проверки самостоятельно и не обходите запрет. Сообщите пользователю пути, попросите запустить вручную и завершите ход. Если нужны ещё проверки, их можно добавить тем же способом — они попадут в тот же скрипт.`
          } catch (error) {
            return `token-forecast: проверки заблокированы, но не удалось создать лаунчер: ${String(error?.message ?? error)}. Сообщите пользователю об ошибке и завершите ход.`
          }
        }
      }
    }

    // Hard peak policy for subagent spawning.
    if (settings.subagentPeakPolicy === 'deny' && this.isDelegationTool(name)) {
      const clock = buildTariffClock(Date.now(), this.holidayCalendar, this.holidayMeta)
      if (clock.band === 'peak') {
        this.recordStop(sessionId, 'subagentPeak', 'сейчас пик ×2')
        return 'token-forecast: сейчас пиковый тариф ×2 — запуск субагентов запрещён настройкой subagentPeakPolicy=deny. Завершите ход и сообщите пользователю.'
      }
    }

    // Loop denial: block the next identical call once the streak threshold is
    // reached. If anything differs (arguments or tool), allow the new attempt.
    if (settings.loopPolicy === 'deny' && analysis !== undefined && analysis.loop.currentStreak >= settings.loopRepeatThreshold) {
      const key = this.toolCallKey(name, exec.arguments)
      if (analysis.loop.currentKey === key) {
        const detail = `${name} × ${analysis.loop.currentStreak} (порог ${settings.loopRepeatThreshold})`
        this.recordStop(sessionId, 'loop', detail)
        return `token-forecast: повторяющийся вызов заблокирован (${detail}). Измените подход или завершите ход и сообщите пользователю.`
      }
    }

    // Hard budget / child limit enforcement when budgetMode=stop. The fresh
    // pre-step check is the main gate; this guard also prevents further tools
    // once the limit is reached. Core protection does not disable SmartECO.
    if (settings.budgetMode === 'stop') {
      const stop = this.guardHardStop(exec, sessionId, analysis)
      if (stop !== null) {
        this.recordStop(sessionId, stop.kind, stop.detail)
        if (depth > 0) this.interruptSubagent(sessionId)
        return `token-forecast: ${stop.message} Работа остановлена; завершите ход и сообщите пользователю.`
      }
    }

    if (settings.readRequireRange === true && name === 'read') {
      const args = exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {}
      if (args.offset !== undefined || args.limit !== undefined) return undefined
      const filePath = args.file_path ?? args.path ?? args.filePath
      if (typeof filePath !== 'string' || filePath.length === 0) return undefined
      try {
        const cwd = typeof exec.host?.cwd === 'string' && exec.host.cwd.length > 0 ? exec.host.cwd : process.cwd()
        const absolute = resolve(cwd, filePath)
        const stat = statSync(absolute)
        if (stat.isFile() && stat.size > 200_000) {
          return `token-forecast: файл ${filePath} большой (${Math.round(stat.size / 1024)} КБ). Прочитайте его частями с offset/limit, чтобы не раздувать контекст.`
        }
      } catch { /* the read tool itself reports missing or remote paths */ }
    }
    return undefined
  }

  /**
   * New tool results above the configured limits are saved in full to a file
   * and replaced with a bounded head/tail plus the path. Old results are never
   * rewritten. Errors and non-text content are left untouched. Core protection
   * keeps model/reasoning unchanged but no longer disables SmartECO trimming.
   */
  /** Build a task-scoped snapshot only from provider usage and DSH tokenMeter data. */
  telemetryForSession(sessionId) {
    const analysis = this.analysisSync(sessionId)
    const turn = analysis?.openTurn ?? null
    let context = {}
    try {
      const live = this.ctx.sessions.get(sessionId)
      const pressure = live ? this.ctx.tokenMeter.contextPressure(live) : null
      const usedTokens = Number.isFinite(pressure?.pressureTokens) ? pressure.pressureTokens
        : Number.isFinite(pressure?.projectedTokens) ? pressure.projectedTokens : null
      const windowTokens = Number.isFinite(pressure?.contextWindow) ? pressure.contextWindow : null
      context = { usedTokens, windowTokens }
    } catch { /* unavailable context telemetry remains null */ }
    return buildTurnTelemetrySnapshot({ turn, context })
  }

  /** Resolve the active local optimizer policy without an extra model call. */
  optimizerPolicyFor(sessionId, text = '') {
    const settings = this.settings
    const task = classifyTask(text)
    const previous = this.adaptiveControllerSessions.get(sessionId) ?? createAdaptiveState()
    const telemetry = this.telemetryForSession(sessionId)
    const signals = deriveFeedbackSignals({
      telemetry,
      costLimitCny: settings.turnStopCny > 0 ? settings.turnStopCny : null,
    })
    const adaptiveEnabled = settings.smartMode === true
      && settings.adaptiveControllerEnabled === true
      && settings.smartModeProfile !== 'manual'
    const adaptive = evaluateAdaptiveController({
      enabled: adaptiveEnabled,
      configuredProfile: settings.smartMode === true ? (settings.smartModeProfile ?? 'auto') : 'manual',
      configuredContextProfile: settings.smartContextEnabled === true ? (settings.smartContextProfile ?? 'auto') : 'manual',
      task,
      signals,
      previousState: previous,
    })
    this.adaptiveControllerSessions.set(sessionId, adaptive)
    const lastDecision = [...this.controllerHistory].reverse().find(row => row.sessionId === sessionId)
    if (adaptiveEnabled && (!lastDecision || lastDecision.profile !== adaptive.profile || lastDecision.reason !== adaptive.lastReason
      || lastDecision.telemetry?.contextPressure !== telemetry.contextPressure
      || lastDecision.telemetry?.costCny !== telemetry.costCny)) {
      this.controllerHistory = appendControllerDecision(this.controllerHistory, {
        sessionId, state: adaptive, telemetry,
      })
      // Decision logging is best-effort and must never interfere with a task.
      Promise.resolve().then(() => this.persist(this.controllerHistoryFile, {
        version: 1, decisions: this.controllerHistory,
      })).catch(() => undefined)
    }
    const lock = this.adaptiveSafetyLocks.has(sessionId)
    const resolved = lock
      ? resolveOptimizationPolicy('manual', 'manual', task)
      : adaptiveEnabled
        ? resolveOptimizationPolicy(adaptive.profile, adaptive.contextProfile, task)
        : resolveOptimizationPolicy(
          settings.smartMode === true ? (settings.smartModeProfile ?? 'auto') : 'manual',
          settings.smartContextEnabled === true ? (settings.smartContextProfile ?? 'auto') : 'manual',
          task,
        )
    return {
      profile: resolved.profile,
      contextProfile: resolved.contextProfile,
      complexity: task.complexity,
      reasonCode: task.reason,
      taskKind: task.kind,
      confidence: task.confidence,
      outputTokenBudget: resolved.outputTokenBudget,
      adaptiveController: summarizeAdaptiveState(adaptive),
      safetyLock: lock,
    }
  }

  recordAdaptiveFailure(sessionId, reason = 'optimizer-error', telemetry = null) {
    if (typeof sessionId !== 'string' || !sessionId) return
    const previous = this.adaptiveControllerSessions.get(sessionId) ?? createAdaptiveState()
    const settings = this.settings
    const next = evaluateAdaptiveController({
      enabled: settings.smartMode === true && settings.adaptiveControllerEnabled === true && settings.smartModeProfile !== 'manual',
      configuredProfile: settings.smartMode === true ? settings.smartModeProfile : 'manual',
      configuredContextProfile: settings.smartContextEnabled === true ? settings.smartContextProfile : 'manual',
      task: { complexity: 'complex', kind: 'unknown' },
      signals: reason === 'quality-regression'
        ? { qualityRegression: true } : { optimizerError: true },
      previousState: previous,
    })
    if (next.enabled && next.rolledBack) this.adaptiveSafetyLocks.add(sessionId)
    this.adaptiveControllerSessions.set(sessionId, next)
    if (next.enabled && next.rolledBack) {
      this.controllerHistory = appendControllerDecision(this.controllerHistory, {
        sessionId, state: next, telemetry: telemetry ?? this.telemetryForSession(sessionId),
      })
      Promise.resolve().then(() => this.persist(this.controllerHistoryFile, {
        version: 1, decisions: this.controllerHistory,
      })).catch(() => undefined)
    }
    return next
  }

  async postProcessToolResult(exec, result, decision) {
    if (this.disposed || decision === null || typeof decision !== 'object' || decision.kind !== 'accept') return decision
    if (Object.hasOwn(decision, 'value')) return decision
    if (result?.isError === true) return decision
    const content = decision.content ?? result?.content
    if (!Array.isArray(content) || content.length === 0) return decision
    if (!content.every(block => block !== null && block?.type === 'text' && typeof block.text === 'string')) return decision
    const fullText = content.map(block => block.text).join('')
    const lines = fullText.length === 0 ? 0 : fullText.split('\n').length
    const settings = this.settings
    const sessionId = typeof exec?.agent?.id === 'string' && exec.agent.id.length > 0 ? exec.agent.id : 'unknown'
    const taskPrompt = this.analysisSync(sessionId)?.lastHumanMessage?.prompt ?? ''
    // Explicit output limits work on their own, even when both smart modes are
    // off. Profiles may narrow them only while their own mode is enabled.
    const modePolicy = settings.smartMode === true || settings.smartContextEnabled === true
      ? this.optimizerPolicyFor(sessionId, `${taskPrompt}\n${fullText.slice(0, 12000)}`)
      : { profile: 'manual', contextProfile: 'manual', outputTokenBudget: 0, preserveErrors: true }
    const policy = applyOptimizationGuards(modePolicy, settings)
    const stats = this.outputStats.get(sessionId) ?? { trimmed: 0, savedChars: 0, lastFile: null, lastTool: null, lastAt: null, lastOversize: null }
    // Token estimate is deliberately conservative and labelled approximate: DSH does not expose a tokenizer here.
    let effectiveMaxChars = settings.toolOutputMaxChars
    let effectiveMaxTokens = settings.toolOutputMaxTokens > 0 ? settings.toolOutputMaxTokens : 0
    if (settings.smartMode === true && settings.toolOutputMode === 'trim' && policy.profile !== 'manual') {
      const profileTokens = policy.outputTokenBudget > 0 ? policy.outputTokenBudget : 0
      if (profileTokens > 0) effectiveMaxTokens = effectiveMaxTokens > 0 ? Math.min(effectiveMaxTokens, profileTokens) : profileTokens
    }
    if (settings.smartContextEnabled === true && settings.toolOutputMode === 'trim' && policy.contextProfile !== 'manual') {
      const contextChars = policy.contextProfile === 'economy' ? 6000 : policy.contextProfile === 'work' ? 16000 : policy.contextProfile === 'full' ? 0 : 0
      if (contextChars > 0) effectiveMaxChars = effectiveMaxChars > 0 ? Math.min(effectiveMaxChars, contextChars) : contextChars
    }
    // Core protection must not disable savings, but it must not cut large API /
    // source outputs too aggressively either. It keeps generous floors in BOTH
    // dimensions: characters/lines AND estimated model tokens.
    const coreProtected = settings.coreMode === true
    if (coreProtected) {
      if (effectiveMaxChars > 0) effectiveMaxChars = Math.max(effectiveMaxChars, CORE_OUTPUT_FLOOR_CHARS)
      if (effectiveMaxTokens > 0) effectiveMaxTokens = Math.max(effectiveMaxTokens, CORE_OUTPUT_FLOOR_TOKENS)
    }
    const effectiveMaxLines = settings.toolOutputMaxLines > 0
      ? (coreProtected ? Math.max(settings.toolOutputMaxLines, CORE_OUTPUT_FLOOR_LINES) : settings.toolOutputMaxLines)
      : 0
    const fullTokens = estimateTokensApprox(fullText)
    const overChars = effectiveMaxChars > 0 && fullText.length > effectiveMaxChars
    const overLines = effectiveMaxLines > 0 && lines > effectiveMaxLines
    const overTokens = effectiveMaxTokens > 0 && fullTokens > effectiveMaxTokens
    const overWarn = settings.toolOutputWarnChars > 0 && fullText.length > settings.toolOutputWarnChars
    if (!overChars && !overLines && !overTokens && !overWarn) return decision
    stats.lastOversize = { tool: exec?.name ?? 'tool', chars: fullText.length, lines, at: Date.now(), trimmed: false }
    // Only an explicit controller safety lock or a non-trim mode leaves the
    // result intact. Core protection no longer disables SmartECO trimming:
    // errors and non-text blocks are skipped above, the full output is saved
    // to disk before replacement, and important diagnostic lines are kept.
    if (policy.safetyLock === true || settings.toolOutputMode !== 'trim' || (!overChars && !overLines && !overTokens)) {
      this.outputStats.set(sessionId, stats)
      return decision
    }
    const charLimit = effectiveMaxChars > 0 ? effectiveMaxChars : fullText.length
    let excerpt
    try {
      excerpt = selectToolExcerpt(fullText, charLimit, exec?.name ?? 'tool', effectiveMaxTokens)
    } catch {
      this.recordAdaptiveFailure(sessionId, 'optimizer-error')
      return decision
    }
    if (excerpt.omittedChars <= 0 || excerpt.text.length >= fullText.length) return decision
    const omitted = excerpt.omittedChars
    const safeTool = String(exec?.name ?? 'tool').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'tool'
    const file = join(this.outputsDir, `${Date.now()}-${randomUUID().slice(0, 8)}-${safeTool}.log`)
    try {
      await mkdir(this.outputsDir, { recursive: true })
      await writeFile(file, fullText, 'utf8')
    } catch { return decision }
    const marker = `\n\n[... вывод инструмента сокращён token-forecast: опущено ${omitted} символов; полный вывод сохранён в ${file} ...]\n\n`
    stats.trimmed += 1
    stats.savedChars += omitted
    stats.savedTokensApprox = (stats.savedTokensApprox ?? 0) + Math.max(0, estimateTokensApprox(fullText) - estimateTokensApprox(excerpt.text))
    stats.lastFile = file
    stats.lastTool = exec?.name ?? 'tool'
    stats.lastAt = Date.now()
    stats.lastOversize.trimmed = true
    this.outputStats.set(sessionId, stats)
    return {
      kind: 'accept',
      content: [{ type: 'text', text: excerpt.text + marker }],
      ...(Array.isArray(decision.additionalContexts) && decision.additionalContexts.length > 0 ? { additionalContexts: decision.additionalContexts } : {}),
    }
  }

  /* --------------------------- stage 2 control --------------------------- */

  /** Core protection is an explicit user setting and never changes automatically. */
  isCoreActive(sessionId) {
    return this.settings.coreMode === true
  }

  /** Synchronous analysis of a live session, shared with the async cache. */
  analysisSync(sessionId) {
    const live = this.ctx.sessions.get(sessionId)
    if (live === undefined) return undefined
    try {
      const cached = this.analysisCache.get(sessionId)
      if (cached !== undefined && cached.seq === live.seq) return cached.analysis
      const analysis = analyzeSession(live.snapshotEvents(), Date.now(), { excludeInherited: true })
      this.analysisCache.set(sessionId, { seq: live.seq, analysis })
      return analysis
    } catch { return undefined }
  }

  toolCallKey(name, args) {
    const tool = typeof name === 'string' && name.length > 0 ? name : 'tool'
    let text
    if (typeof args === 'string') {
      try { text = JSON.stringify(JSON.parse(args)) } catch { text = args }
    } else {
      text = JSON.stringify(args ?? '')
    }
    return tool + '\u0000' + text
  }

  recordStop(sessionId, kind, detail) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return
    this.stopNotices.set(sessionId, { kind, detail, at: Date.now() })
  }

  contextRatioForSession(session) {
    try {
      const pressure = this.ctx.tokenMeter.contextPressure(session)
      const used = typeof pressure?.pressureTokens === 'number' && pressure.pressureTokens > 0
        ? pressure.pressureTokens
        : typeof pressure?.projectedTokens === 'number' && pressure.projectedTokens > 0 ? pressure.projectedTokens : null
      const window = typeof pressure?.contextWindow === 'number' && pressure.contextWindow > 0 ? pressure.contextWindow : null
      if (used !== null && window !== null) return used / window
    } catch { /* fall through */ }
    return null
  }

  /** Resolve the DSH compaction service, preferring the injected instance. */
  getCompactionService(agent) {
    if (this.compactionService !== null && this.compactionService !== undefined) return this.compactionService
    try {
      const direct = this.ctx.compaction
      if (direct !== undefined && direct !== null) return direct
    } catch { /* service not injected into this context */ }
    if (typeof this.ctx.get === 'function') {
      try {
        const loose = this.ctx.get('compaction', false)
        if (loose !== undefined && loose !== null) return loose
      } catch { /* fall through to the strict lookup */ }
      const strict = this.ctx.get('compaction')
      if (strict !== undefined && strict !== null) return strict
    }
    const agentCtx = agent?.ctx
    if (agentCtx && agentCtx !== this.ctx && typeof agentCtx.get === 'function') {
      try {
        let direct = null
        try { direct = agentCtx.compaction } catch { /* not injected into agent context */ }
        const fromAgent = direct ?? agentCtx.get('compaction', false) ?? agentCtx.get('compaction')
        if (fromAgent !== undefined && fromAgent !== null) return fromAgent
      } catch { /* best-effort fallback */ }
    }
    return this.compactionServiceFromRegistry()
  }

  /** Read active service provisions from the Cordis registry, bypassing context visibility. */
  compactionServiceFromRegistry() {
    try {
      const registry = this.ctx.registry
      if (!registry || typeof registry.entries !== 'function') return undefined
      for (const [, runtime] of registry.entries()) {
        for (const fiber of runtime?.fibers ?? []) {
          if (fiber?.state !== 2) continue
          for (const provision of fiber?.provisions ?? []) {
            if (provision?.name === 'compaction' && provision.value !== undefined && provision.value !== null) {
              return provision.value
            }
          }
        }
      }
    } catch { /* registry shape is internal; fall back to undefined */ }
    return undefined
  }

  /** Small diagnostic view of compaction-related Cordis runtimes and fiber states. */
  compactionRegistrySnapshot() {
    try {
      const registry = this.ctx.registry
      if (!registry || typeof registry.entries !== 'function') return null
      const rows = []
      for (const [callback, runtime] of registry.entries()) {
        const name = runtime?.name ?? callback?.name ?? ''
        if (!/compaction|command-compact|token-forecast/i.test(String(name))) continue
        const fibers = []
        for (const fiber of runtime?.fibers ?? []) {
          fibers.push({
            state: fiber.state,
            provisions: [...(fiber.provisions ?? [])].map(provision => provision?.name).filter(Boolean),
          })
        }
        rows.push({ name: String(name), fibers })
      }
      return rows
    } catch (error) {
      return { error: String(error) }
    }
  }

  /**
   * A manual press while the agent is busy is queued and runs as soon as the
   * current turn releases the agent. Otherwise the normal idle auto-compaction
   * policy runs.
   */
  clearManualCompactionRetry(sessionId) {
    const timer = this.manualCompactionRetries.get(sessionId)
    if (timer !== undefined) {
      clearTimeout(timer)
      this.manualCompactionRetries.delete(sessionId)
    }
  }

  /**
   * An idle notification can arrive just before DSH releases its maintenance
   * lock, or just as a new turn starts. Keep the queued manual request alive
   * for a few short retries instead of losing it until another idle event.
   */
  scheduleManualCompactionRetry(agent, attempt = 1) {
    const sessionId = agent?.id
    if (this.disposed || typeof sessionId !== 'string' || !this.pendingManualCompactions.has(sessionId)) return
    this.clearManualCompactionRetry(sessionId)
    if (attempt > 5) {
      this.recordCompactionDebug(agent, { phase: 'scheduled-retry-exhausted', attempts: attempt - 1 })
      return
    }
    const timer = setTimeout(() => {
      this.manualCompactionRetries.delete(sessionId)
      if (this.disposed || !this.pendingManualCompactions.has(sessionId)) return
      let current = agent
      try {
        const agents = this.dshService('agents')
        const live = typeof agents?.get === 'function' ? agents.get(sessionId) : undefined
        if (live !== undefined) current = live
      } catch { /* keep the captured agent */ }
      void this.handleAgentIdle(current, attempt)
    }, Math.min(4000, 400 * attempt))
    if (typeof timer.unref === 'function') timer.unref()
    this.manualCompactionRetries.set(sessionId, timer)
  }

  async handleAgentIdle(agent, retryAttempt = 0) {
    const sessionId = agent?.id
    if (typeof sessionId === 'string' && this.pendingManualCompactions.has(sessionId)) {
      this.pendingManualCompactions.delete(sessionId)
      const outcome = await this.compactAgentNow(agent)
      if (outcome?.busy === true) {
        this.pendingManualCompactions.add(sessionId)
        this.recordCompactionDebug(agent, { phase: 'scheduled-idle-busy', attempt: retryAttempt + 1 })
        this.scheduleManualCompactionRetry(agent, retryAttempt + 1)
        return
      }
      this.clearManualCompactionRetry(sessionId)
      this.recordCompactionDebug(agent, {
        phase: 'scheduled-idle',
        outcome: outcome?.ok === true ? (outcome.compacted ? 'compacted' : 'no-range') : 'error',
        error: outcome?.error ?? null,
        forced: outcome?.forced === true,
      })
      const state = this.autoCompactState.get(sessionId) ?? { busy: false, lastAt: 0 }
      state.lastAt = Date.now()
      this.autoCompactState.set(sessionId, state)
      return
    }
    await this.maybeAutoCompact(agent)
  }

  async maybeAutoCompact(agent) {
    if (this.disposed || this.settings.compactMode !== 'auto') return
    // FULL context is an explicit preservation policy: do not auto-compact behind the user's back.
    if (this.settings.smartContextEnabled === true && this.settings.smartContextProfile === 'full') return
    const sessionId = agent?.id
    if (typeof sessionId !== 'string' || sessionId.length === 0) return
    const live = this.ctx.sessions.get(sessionId)
    if (live === undefined) return
    const state = this.autoCompactState.get(sessionId) ?? { busy: false, lastAt: 0 }
    if (state.busy || Date.now() - state.lastAt < 120_000) return
    const ratio = this.contextRatioForSession(live)
    if (ratio === null || ratio < this.settings.contextCompactRatio) return
    let pressure = null
    try { pressure = this.ctx.tokenMeter.contextPressure(live) } catch { /* use ratio-only safety */ }
    const analysis = this.analysisSync(sessionId)
    const economics = evaluateCompactionEconomics({
      usedTokens: Number.isFinite(pressure?.pressureTokens) ? pressure.pressureTokens : Number.isFinite(pressure?.projectedTokens) ? pressure.projectedTokens : null,
      contextWindow: Number.isFinite(pressure?.contextWindow) ? pressure.contextWindow : null,
      averageStepCostCny: analysis?.statistics?.averageStepCostCny,
      cacheHitRatio: analysis?.statistics?.cacheHitRatio,
      safetyRatio: 0.92,
    })
    // Compaction is deferred when its conservative estimated cost exceeds
    // expected savings. At >=92% pressure the safety override takes precedence.
    if (economics.decision !== 'compact') {
      this.recordCompactionDebug(sessionId, {
        phase: 'economic-compaction-deferred',
        reason: economics.reason,
        ratio: economics.ratio ?? ratio,
        estimatedNetSavingCny: economics.estimatedNetSavingCny ?? null,
      })
      return
    }
    const compaction = this.getCompactionService(agent)
    if (compaction === undefined || typeof compaction.compactNow !== 'function') return
    state.busy = true
    state.lastAt = Date.now()
    this.autoCompactState.set(sessionId, state)
    try {
      this.recordCompactionDebug(sessionId, {
        phase: 'economic-compaction-approved',
        reason: economics.reason,
        ratio: economics.ratio ?? ratio,
        estimatedNetSavingCny: economics.estimatedNetSavingCny ?? null,
        estimate: economics.estimate ?? 'safety-override',
      })
      await compaction.compactNow(agent, AbortSignal.timeout(180000))
    } catch { /* auto compaction is best-effort; user can use the button */ } finally {
      state.busy = false
    }
  }

  /** Stop one live child through DSH's own Subagent service, not only a guard rejection. */
  interruptSubagent(sessionId) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return false
    try {
      const subagents = this.dshService('subagents')
      if (subagents !== undefined && typeof subagents.interrupt === 'function') {
        subagents.interrupt(sessionId, { kind: 'user' })
        return true
      }
      if (subagents !== undefined && typeof subagents.interruptByUser === 'function') {
        subagents.interruptByUser(sessionId)
        return true
      }
    } catch { /* optional service; the guard/pre-step rejection still stops the step */ }
    return false
  }

  /** Enforce hard stops before a step. Child limits also cancel the live child run. */
  async enforcePreStep(agent, live, depth) {
    const sessionId = agent?.id
    const stop = await this.evaluatePreStepStop(agent, live, depth)
    if (stop === null) return null
    this.recordStop(sessionId, stop.kind, stop.detail)
    if (depth > 0) this.interruptSubagent(sessionId)
    return { kind: 'reject' }
  }

  async evaluatePreStepStop(agent, live, depth) {
    if (this.disposed || this.settings.budgetMode !== 'stop') return null
    const sessionId = agent?.id
    if (typeof sessionId !== 'string') return null
    const settings = applyEffectiveControls(this.settings)
    if (depth > 0) {
      const analysis = this.analysisSync(sessionId)
      if (analysis === undefined) return null
      if (settings.subagentMaxCalls > 0 && analysis.totals.calls >= settings.subagentMaxCalls) {
        return { kind: 'subagentCalls', detail: `${analysis.totals.calls} вызовов ≥ ${settings.subagentMaxCalls}` }
      }
      if (settings.subagentStopCny > 0 && analysis.totals.costCny >= settings.subagentStopCny) {
        return { kind: 'subagentCost', detail: `${analysis.totals.costCny.toFixed(4)} ¥ ≥ ${settings.subagentStopCny} ¥` }
      }
      return null
    }
    const now = Date.now()
    let analysis
    try { analysis = await this.getAnalysis(sessionId, now) } catch { return null }
    let aggregation
    try {
      const subCtx = await this.collectSubagents(sessionId, now)
      aggregation = this.aggregateSubagents(analysis, subCtx, now)
    } catch {
      aggregation = { attributed: new Map(), childTotal: { costCny: 0, totalTokens: 0 } }
    }
    const currentTurn = analysis.openTurn ?? (analysis.turns.length > 0 ? analysis.turns[analysis.turns.length - 1] : null)
    const childTurn = currentTurn !== null ? aggregation.attributed.get(currentTurn.turn) : undefined
    const turnCostCny = (currentTurn?.usage?.costCny ?? 0) + (childTurn?.costCny ?? 0)
    const turnTokens = (currentTurn?.usage?.totalTokens ?? 0) + (childTurn?.totalTokens ?? 0)
    const sessionCostCny = (analysis.totals.costCny ?? 0) + (aggregation.childTotal?.costCny ?? 0)
    const sessionTokens = (analysis.totals.totalTokens ?? 0) + (aggregation.childTotal?.totalTokens ?? 0)
    if (settings.turnStopCny > 0 && turnCostCny >= settings.turnStopCny) {
      return { kind: 'budgetTurn', detail: `${turnCostCny.toFixed(4)} ¥ ≥ ${settings.turnStopCny} ¥` }
    }
    if (settings.sessionStopCny > 0 && sessionCostCny >= settings.sessionStopCny) {
      return { kind: 'budgetSession', detail: `${sessionCostCny.toFixed(4)} ¥ ≥ ${settings.sessionStopCny} ¥` }
    }
    if (settings.tokenLimitsEnabled === true && settings.turnStopTokens > 0 && turnTokens >= settings.turnStopTokens) {
      return { kind: 'budgetTokens', detail: `${turnTokens} токенов хода ≥ ${settings.turnStopTokens}` }
    }
    if (settings.tokenLimitsEnabled === true && settings.sessionStopTokens > 0 && sessionTokens >= settings.sessionStopTokens) {
      return { kind: 'budgetTokens', detail: `${sessionTokens} токенов сессии ≥ ${settings.sessionStopTokens}` }
    }
    return null
  }

  guardHardStop(exec, sessionId, analysisInput) {
    const settings = applyEffectiveControls(this.settings)
    const live = this.ctx.sessions.get(sessionId)
    const depth = Number.isSafeInteger(live?.header?.delegationDepth) ? live.header.delegationDepth : 0
    const analysis = analysisInput ?? this.analysisSync(sessionId)
    if (depth > 0) {
      if (analysis === undefined) return null
      if (settings.subagentMaxCalls > 0 && analysis.totals.calls >= settings.subagentMaxCalls) {
        return { kind: 'subagentCalls', detail: `${analysis.totals.calls} вызовов ≥ ${settings.subagentMaxCalls}`, message: `субагент достиг лимита вызовов (${analysis.totals.calls}/${settings.subagentMaxCalls}).` }
      }
      if (settings.subagentStopCny > 0 && analysis.totals.costCny >= settings.subagentStopCny) {
        return { kind: 'subagentCost', detail: `${analysis.totals.costCny.toFixed(4)} ¥ ≥ ${settings.subagentStopCny} ¥`, message: `субагент достиг порога стоимости (${analysis.totals.costCny.toFixed(4)} ¥).` }
      }
      return null
    }
    const control = this.lastControl.get(sessionId)
    const currentTurn = analysis?.openTurn ?? (analysis?.turns?.length > 0 ? analysis.turns[analysis.turns.length - 1] : null)
    const controlTurnMatches = control !== undefined && control.budgets?.turn?.turn !== null && control.budgets?.turn?.turn === currentTurn?.turn
    const turnCostCny = Math.max(currentTurn?.usage?.costCny ?? 0, controlTurnMatches ? (control.budgets.turn.costCny ?? 0) : 0)
    const turnTokens = Math.max(currentTurn?.usage?.totalTokens ?? 0, controlTurnMatches && control.budgets?.tokens?.enabled === true ? (control.budgets.tokens.turnTokens ?? 0) : 0)
    const sessionCostCny = Math.max(analysis?.totals?.costCny ?? 0, control?.budgets?.session?.costCny ?? 0)
    const sessionTokens = Math.max(analysis?.totals?.totalTokens ?? 0, control?.budgets?.tokens?.sessionTokens ?? 0)
    if (analysis === undefined && control === undefined) return null
    if (settings.turnStopCny > 0 && turnCostCny >= settings.turnStopCny) {
      return { kind: 'budgetTurn', detail: `${turnCostCny.toFixed(4)} ¥ ≥ ${settings.turnStopCny} ¥`, message: `достигнут лимит хода (${turnCostCny.toFixed(4)} ¥ из ${settings.turnStopCny} ¥).` }
    }
    if (settings.sessionStopCny > 0 && sessionCostCny >= settings.sessionStopCny) {
      return { kind: 'budgetSession', detail: `${sessionCostCny.toFixed(4)} ¥ ≥ ${settings.sessionStopCny} ¥`, message: `достигнут лимит сессии (${sessionCostCny.toFixed(4)} ¥ из ${settings.sessionStopCny} ¥).` }
    }
    if (settings.tokenLimitsEnabled === true && settings.turnStopTokens > 0 && turnTokens >= settings.turnStopTokens) {
      return { kind: 'budgetTokens', detail: `${turnTokens} токенов хода ≥ ${settings.turnStopTokens}`, message: `достигнут лимит токенов хода (${turnTokens} из ${settings.turnStopTokens}).` }
    }
    if (settings.tokenLimitsEnabled === true && settings.sessionStopTokens > 0 && sessionTokens >= settings.sessionStopTokens) {
      return { kind: 'budgetTokens', detail: `${sessionTokens} токенов сессии ≥ ${settings.sessionStopTokens}`, message: `достигнут лимит токенов сессии (${sessionTokens} из ${settings.sessionStopTokens}).` }
    }
    return null
  }

  isShellToolName(name) {
    return typeof name === 'string' && (SHELL_TOOLS.has(name) || name.startsWith('terminal_'))
  }

  commandTextOf(exec) {
    const args = exec?.arguments
    if (typeof args === 'string') return args
    if (args === null || typeof args !== 'object') return ''
    for (const key of ['command', 'script', 'code', 'cmd', 'text', 'input', 'arguments']) {
      if (typeof args[key] === 'string' && args[key].length > 0) return args[key]
    }
    return ''
  }

  customPatterns(raw) {
    return String(raw ?? '').split(/[\n,;]+/).map(item => item.trim().toLowerCase()).filter(Boolean)
  }

  readPackageScript(scriptName, cwd) {
    if (typeof scriptName !== 'string' || scriptName.length === 0) return null
    let dir = resolve(cwd)
    for (let depth = 0; depth < 8; depth += 1) {
      const manifestPath = join(dir, 'package.json')
      if (existsSync(manifestPath)) {
        try {
          const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
          const command = manifest?.scripts?.[scriptName]
          if (typeof command === 'string' && command.length > 0) return { command, cwd: dir }
        } catch { /* malformed package.json: fall back to name heuristics */ }
      }
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
    return null
  }

  segmentMatches(segment, cwd, kind, visited) {
    const tokens = unwrapCommandTokens(shellTokens(segment))
    if (tokens.length === 0) return false
    const run = packageRunOf(tokens)
    if (run === null) return false
    if (kind === 'heavy' ? HEAVY_SCRIPT_NAME.test(run.script) : CHECK_SCRIPT_NAME.test(run.script)) return true
    const base = run.dir !== null && run.dir !== undefined ? resolve(cwd, run.dir) : cwd
    const resolved = this.readPackageScript(run.script, base)
    if (resolved === null) return false
    const key = kind + '|' + resolved.cwd + '|' + run.script
    if (visited.has(key)) return false
    visited.add(key)
    return kind === 'heavy'
      ? this.isHeavyCommand(resolved.command, resolved.cwd, visited)
      : this.isCheckCommand(resolved.command, resolved.cwd, visited)
  }

  /**
   * The detector covers shell chains, wrappers and package.json scripts. It is
   * still a deterministic heuristic; the system prompt requires an agent that
   * suspects a missed heavy/check command to hand off instead of running it.
   */
  isHeavyCommand(command, cwd = null, visited = new Set()) {
    const raw = String(command ?? '')
    if (HEAVY_COMMAND_PATTERNS.some(pattern => pattern.test(raw))) return true
    const lower = raw.toLowerCase()
    if (this.customPatterns(this.settings.heavyCommandPatterns).some(pattern => lower.includes(pattern))) return true
    const seen = visited instanceof Set ? visited : new Set()
    let current = typeof cwd === 'string' && cwd.length > 0 ? resolve(cwd) : process.cwd()
    for (const segment of splitShellSegments(raw)) {
      const cd = parseCd(unwrapCommandTokens(shellTokens(segment)))
      if (cd !== null) { current = resolve(current, cd); continue }
      if (this.segmentMatches(segment, current, 'heavy', seen)) return true
    }
    return false
  }

  isCheckCommand(command, cwd = null, visited = new Set()) {
    const raw = String(command ?? '')
    if (CHECK_COMMAND_PATTERNS.some(pattern => pattern.test(raw))) return true
    const lower = raw.toLowerCase()
    if (this.customPatterns(this.settings.checksCommandPatterns).some(pattern => lower.includes(pattern))) return true
    const seen = visited instanceof Set ? visited : new Set()
    let current = typeof cwd === 'string' && cwd.length > 0 ? resolve(cwd) : process.cwd()
    for (const segment of splitShellSegments(raw)) {
      const cd = parseCd(unwrapCommandTokens(shellTokens(segment)))
      if (cd !== null) { current = resolve(current, cd); continue }
      if (this.segmentMatches(segment, current, 'checks', seen)) return true
    }
    return false
  }

  isDelegationTool(name) {
    return typeof name === 'string' && /^subagent(?:_|$)/.test(name)
  }

  workingDirFor(exec, sessionId) {
    if (typeof exec?.host?.cwd === 'string' && exec.host.cwd.length > 0) return exec.host.cwd
    const live = this.ctx.sessions.get(sessionId)
    try {
      const workingDirectory = this.dshService('workingDirectory')
      if (workingDirectory !== undefined && typeof workingDirectory.get === 'function' && live !== undefined) {
        const dir = workingDirectory.get(live)
        if (typeof dir === 'string' && dir.length > 0) return dir
      }
    } catch { /* fall back to header/process cwd */ }
    if (typeof live?.header?.cwd === 'string' && live.header.cwd.length > 0) return live.header.cwd
    return process.cwd()
  }

  writeHandoffLauncher(kind, commands, cwd, fixedId = null) {
    const id = fixedId ?? `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`
    const prefix = kind === 'checks' ? 'run-checks' : 'run-build'
    const base = `${prefix}-${id}`
    const ps1Name = `${base}.ps1`
    const logName = `${kind === 'checks' ? 'checks' : 'build'}-${id}.log`
    const summaryName = kind === 'checks' ? `checks-summary-${id}.txt` : null
    const dir = typeof cwd === 'string' && cwd.length > 0 ? cwd : process.cwd()
    mkdirSync(dir, { recursive: true })
    const lines = [
      "$ErrorActionPreference = 'Continue'",
      '$OutputEncoding = [Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      '$utf8 = New-Object System.Text.UTF8Encoding($false)',
      `$log = Join-Path $PSScriptRoot '${logName}'`,
    ]
    if (kind === 'checks') lines.push(`$summary = Join-Path $PSScriptRoot '${summaryName}'`)
    lines.push('[System.IO.File]::WriteAllText($log, "=== token-forecast manual ' + kind + ': $(Get-Date -Format o) ===`r`n", $utf8)')
    if (kind === 'checks') lines.push('[System.IO.File]::WriteAllText($summary, "", $utf8)')
    lines.push('$commands = @(')
    commands.forEach((command, index) => {
      const b64 = Buffer.from(String(command), 'utf8').toString('base64')
      const label = kind === 'checks' ? `check ${index + 1}` : 'build'
      lines.push(`  @{ name = '${label}'; command = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}')) }${index < commands.length - 1 ? ',' : ''}`)
    })
    lines.push(')')
    if (kind === 'checks') lines.push('$failed = 0')
    lines.push('foreach ($item in $commands) {')
    lines.push('[System.IO.File]::AppendAllText($log, "`n=== $($item.name) ===`n", $utf8)')
    lines.push('[System.IO.File]::AppendAllText($log, $item.command + "`r`n", $utf8)')
    lines.push('  try {')
    lines.push('    Invoke-Expression $item.command *>&1 | ForEach-Object { [System.IO.File]::AppendAllText($log, [string]$_ + [Environment]::NewLine, $utf8) }')
    lines.push('    $code = $LASTEXITCODE')
    lines.push('  } catch {')
    lines.push('    [System.IO.File]::AppendAllText($log, [string]$_ + [Environment]::NewLine, $utf8)')
    lines.push('    $code = 1')
    lines.push('  }')
    lines.push('  if ($null -eq $code) { $code = 0 }')
    if (kind === 'checks') lines.push('  if ($code -ne 0) { $failed += 1 }')
    if (kind === 'checks') lines.push("  $status = if ($code -eq 0) { 'PASS' } else { 'FAIL' }")
    if (kind === 'checks') lines.push('  [System.IO.File]::AppendAllText($summary, "$status | $($item.name) | exit=$code`r`n", $utf8)')
    lines.push('  [System.IO.File]::AppendAllText($log, "EXIT_CODE=$code`r`n", $utf8)')
    lines.push('}')
    if (kind === 'checks') {
      lines.push('[System.IO.File]::AppendAllText($summary, "TOTAL: $($commands.Count - $failed)/$($commands.Count) passed; log: $log`r`n", $utf8)')
      lines.push('Write-Host "Checks finished: $($commands.Count - $failed)/$($commands.Count) passed. Summary: $summary Log: $log"')
    } else {
      lines.push('Write-Host "Run finished. Exit code: $code. Log: $log"')
    }
    const ps1Path = join(dir, ps1Name)
    writeFileSync(ps1Path, lines.join('\r\n') + '\r\n', 'utf8')
    const launcherKind = this.settings.handoffLauncher === 'ps1' ? 'ps1' : this.settings.handoffLauncher === 'cmd' ? 'cmd' : 'bat'
    let launcherPath = ps1Path
    if (launcherKind !== 'ps1') {
      const wrapperName = `${base}.${launcherKind === 'cmd' ? 'cmd' : 'bat'}`
      const wrapperPath = join(dir, wrapperName)
      const wrapper = [
        '@echo off',
        'chcp 65001 >nul',
        `powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0${ps1Name}"`,
        'echo.',
        'pause',
      ].join('\r\n') + '\r\n'
      writeFileSync(wrapperPath, wrapper, 'utf8')
      launcherPath = wrapperPath
    }
    return {
      id,
      ps1Path,
      launcherPath,
      logPath: join(dir, logName),
      summaryPath: summaryName === null ? null : join(dir, summaryName),
      workdir: dir,
      logName,
      summaryName,
    }
  }

  writeChecksBatch(sessionId, command, cwd, analysis) {
    const turn = analysis?.openTurn?.turn ?? null
    let batch = this.pendingChecks.get(sessionId)
    if (batch === undefined || batch.turn !== turn || Date.now() - batch.createdAt > 30 * 60 * 1000) {
      batch = { turn, createdAt: Date.now(), commands: [] }
      this.pendingChecks.set(sessionId, batch)
    }
    if (!batch.commands.includes(command)) batch.commands.push(command)
    const files = this.writeHandoffLauncher('checks', batch.commands, cwd, batch.id)
    batch.id = files.id
    files.commandCount = batch.commands.length
    return files
  }

  recordHandoff(sessionId, kind, files, commands) {
    const notice = {
      id: files.id,
      kind,
      launcherPath: files.launcherPath,
      ps1Path: files.ps1Path,
      logPath: files.logPath,
      summaryPath: files.summaryPath,
      workdir: files.workdir,
      commandCount: commands === null || commands === undefined ? (files.commandCount ?? 1) : commands.length,
      at: Date.now(),
    }
    if (typeof sessionId === 'string' && sessionId.length > 0) {
      this.handoffNotices.set(sessionId, notice)
      // A handoff requested by a subagent is also surfaced on its root chat.
      try {
        const live = this.ctx.sessions.get(sessionId)
        if ((live?.header?.delegationDepth ?? 0) > 0) {
          const agents = this.dshService('agents')
          const subagents = this.dshService('subagents')
          const agent = agents?.get?.(sessionId)
          const root = agent !== undefined && typeof subagents?.rootOf === 'function' ? subagents.rootOf(agent) : undefined
          if (root !== undefined && typeof root.id === 'string') this.handoffNotices.set(root.id, notice)
        }
      } catch { /* optional services */ }
    }
    return notice
  }

  disposeHandoffPrompt() {
    for (const dispose of this.handoffPromptDisposers.splice(0).reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
  }

  syncHandoffPrompt() {
    this.disposeHandoffPrompt()
    if (this.disposed) return
    if (this.settings.handoffHeavyRun === true) {
      try {
        const off = this.ctx.systemPrompt.section({
          name: 'token-forecast:handoff-heavy-run',
          order: 920,
          interpolate: false,
          retirement: 'Heavy-run handoff is disabled. Follow the normal tool policy again.',
          text: '## Manual heavy builds and renders\nThe user enabled token-forecast handoff for heavy builds/renders. Do not run heavy builds/renders yourself (dotnet build/publish, msbuild, cmake --build, cargo build, npm/pnpm/yarn build, package.json build scripts, Unity/Godot export, Blender, ffmpeg, etc.) and do not try to bypass the guard with another shell, encoding, script or indirection. The detector covers shell chains, wrappers and package.json scripts, but it remains heuristic: if you suspect a heavy command was not caught, do not run it; prepare a launcher yourself and ask the user to run it. When the guard denies such a command, it creates a ready launcher (.ps1 with .bat/.cmd wrapper). Report the launcher path to the user, ask them to run it manually, and finish the turn. Never execute the launcher yourself.',
        })
        this.handoffPromptDisposers.push(() => { try { off() } catch { /* ignore */ } })
      } catch (error) {
        try { this.ctx.logger?.warn?.(`token-forecast: could not add heavy-run handoff prompt: ${String(error)}`) } catch { /* ignore */ }
      }
    }
    if (this.settings.handoffChecks === true) {
      try {
        const off = this.ctx.systemPrompt.section({
          name: 'token-forecast:handoff-checks',
          order: 921,
          interpolate: false,
          retirement: 'Manual checks handoff is disabled. Follow the normal tool policy again.',
          text: '## Manual checks\nThe user enabled token-forecast handoff for checks. Do not run tests, linters, typechecks or check scripts yourself and do not try to bypass the guard. When verification is needed, prefer writing one PowerShell launcher (.ps1 plus .bat/.cmd wrapper with pause) in the workspace that runs all checks sequentially, writes a full log and a short summary (PASS/FAIL per check, exit codes, key errors), and ask the user to run it. The detector covers shell chains, wrappers and package.json scripts, but it remains heuristic: if you suspect a check command was not caught, do not run it; write the launcher and hand it off. If the guard blocks a check command, use the launcher path returned by the denial; further blocked checks are appended to the same script. Report all paths and finish the turn. After the user reports the script has run, read the summary and only the needed log fragments yourself and decide whether everything is correct; never declare success without reading the check results.',
        })
        this.handoffPromptDisposers.push(() => { try { off() } catch { /* ignore */ } })
      } catch (error) {
        try { this.ctx.logger?.warn?.(`token-forecast: could not add checks handoff prompt: ${String(error)}`) } catch { /* ignore */ }
      }
    }
  }

  /* --------------------------- smart mode by spend ------------------------ */

  sessionsDirectory() {
    return resolve(this.dataDir, '..', 'sessions')
  }

  /**
   * Read every local chat log (roots and subagents), attribute child turns to
   * the main turn active at their start, and return spend samples. No model or
   * network call is made.
   */
  scanSpendSessions(sessionsDir = this.sessionsDirectory(), aggregateOptions = {}) {
    const files = []
    const stack = [sessionsDir]
    while (stack.length > 0) {
      const dir = stack.pop()
      let entries
      try { entries = readdirSync(dir, { withFileTypes: true }) } catch { continue }
      for (const entry of entries) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) stack.push(path)
        else if (SESSION_FILE_NAMES.has(entry.name)) files.push(path)
      }
    }
    const now = Date.now()
    const nodes = []
    const seenIds = new Set()
    for (const file of files) {
      let records
      try {
        const buffer = readFileSync(file)
        const text = file.endsWith('.zstd') ? zstdDecompressSync(buffer).toString('utf8') : buffer.toString('utf8')
        records = []
        for (const line of text.split('\n')) {
          if (line.length === 0) continue
          try { records.push(JSON.parse(line)) } catch { /* skip a damaged line */ }
        }
      } catch { continue }
      const header = records.find(record => record?.type === 'session') ?? {}
      const id = typeof header.id === 'string' && header.id.length > 0 ? header.id : file
      if (byId.has(id)) continue
      const parentSession = typeof header.parentSession === 'string' && header.parentSession.length > 0 ? header.parentSession : null
      const depth = Number.isSafeInteger(header.delegationDepth) ? header.delegationDepth : (parentSession === null ? 0 : 1)
      if (seenIds.has(id)) continue
      seenIds.add(id)
      nodes.push({ id, parentSession, depth, records })
    }
    return this.aggregateSpendRecords(nodes, now, aggregateOptions)
  }

  /** Aggregate raw session records from an incremental index into spend samples. */
  aggregateSpendRecords(input, now = Date.now(), options = {}) {
    const includeSignals = options !== null && typeof options === 'object' && options.includeSignals === true
    const nodes = []
    const byId = new Map()
    for (const raw of input) {
      let analysis
      try { analysis = analyzeSession(raw.records, now, { excludeInherited: true }) } catch { continue }
      const header = includeSignals && Array.isArray(raw.records)
        ? raw.records.find(record => record?.type === 'session') ?? {}
        : {}
      const node = {
        id: raw.id,
        parentSession: raw.parentSession,
        depth: raw.depth,
        analysis,
        cwd: includeSignals && typeof header.cwd === 'string' && header.cwd.length > 0 ? header.cwd : null,
        ownRecords: includeSignals ? recordsAfterInheritedPrefix(raw.records) : [],
      }
      if (byId.has(node.id)) continue
      byId.set(node.id, node)
      nodes.push(node)
    }

    const roots = nodes.filter(node => node.depth === 0)
    const descendantsByRoot = new Map(roots.map(root => [root.id, []]))
    let orphans = 0
    for (const node of nodes) {
      if (node.depth === 0) {
        descendantsByRoot.get(node.id).push(node)
        continue
      }
      let current = node
      let root = null
      const seen = new Set()
      while (current !== null && current.parentSession !== null && !seen.has(current.id)) {
        seen.add(current.id)
        const parent = byId.get(current.parentSession)
        if (parent === undefined) break
        if (parent.depth === 0) { root = parent; break }
        current = parent
      }
      if (root === null) orphans += 1
      else descendantsByRoot.get(root.id).push(node)
    }

    const turnCosts = []
    const sessionCosts = []
    const childCalls = []
    const childCosts = []
    let totalCostCny = 0
    const historySignals = includeSignals ? {
      heavyCommands: 0,
      checkCommands: 0,
      repeatMaxStreak: 0,
      largeReadWithoutRange: 0,
      maxToolOutputChars: 0,
      maxToolOutputLines: 0,
      maxTurnCostCny: 0,
      maxSessionCostCny: 0,
      maxTurnTokens: 0,
      maxSessionTokens: 0,
    } : null
    // Only complete root-plus-descendant sets form durable chat totals.
    // Orphans and seeded sources without a local root cannot establish scope.
    const countedNodes = roots.flatMap(root => descendantsByRoot.get(root.id))
    for (const node of countedNodes) {
      const cost = Number(node.analysis.totals?.costCny)
      if (Number.isFinite(cost)) totalCostCny += cost
      if (!includeSignals) continue
      const top = Array.isArray(node.analysis.topToolOutputs) ? node.analysis.topToolOutputs[0] : null
      historySignals.maxToolOutputChars = Math.max(historySignals.maxToolOutputChars, Number(top?.maxChars) || 0)
      historySignals.maxToolOutputLines = Math.max(historySignals.maxToolOutputLines, Number(top?.maxLines) || 0)
      historySignals.repeatMaxStreak = Math.max(historySignals.repeatMaxStreak, Number(node.analysis.loop?.maxStreak) || 0)
      historySignals.largeReadWithoutRange += Number(node.analysis.largeReadWithoutRange) || 0
      for (const event of node.ownRecords ?? []) {
        if (event?.type !== 'tool/call') continue
        const name = event.data?.name
        if (!this.isShellToolName(name)) continue
        let args = event.data?.arguments
        if (typeof args === 'string') {
          try { args = JSON.parse(args) } catch { args = { command: args } }
        }
        const command = this.commandTextOf({ arguments: args })
        if (command.length === 0) continue
        try {
          if (this.isHeavyCommand(command, node.cwd ?? null)) historySignals.heavyCommands += 1
          if (this.isCheckCommand(command, node.cwd ?? null)) historySignals.checkCommands += 1
        } catch { /* detectors are heuristics; never fail the history scan */ }
      }
    }
    for (const root of roots) {
      const members = descendantsByRoot.get(root.id) ?? []
      const rootTurns = Array.isArray(root.analysis.turns) ? root.analysis.turns : []
      const turnMap = new Map()
      const turnTokenMap = new Map()
      for (const turn of rootTurns) {
        const cost = Number(turn?.usage?.costCny)
        turnMap.set(turn.turn, (turnMap.get(turn.turn) ?? 0) + (Number.isFinite(cost) ? cost : 0))
        const tokens = Number(turn?.usage?.totalTokens)
        turnTokenMap.set(turn.turn, (turnTokenMap.get(turn.turn) ?? 0) + (Number.isFinite(tokens) ? tokens : 0))
      }
      for (const member of members) {
        if (member === root) continue
        for (const childTurn of member.analysis.turns ?? []) {
          const mainTurn = mainTurnForChildStart(rootTurns, childTurn.startTime)
          if (mainTurn === null) continue
          const cost = Number(childTurn?.usage?.costCny)
          const safeCost = Number.isFinite(cost) ? cost : 0
          if (safeCost !== 0) turnMap.set(mainTurn, (turnMap.get(mainTurn) ?? 0) + safeCost)
          const tokens = Number(childTurn?.usage?.totalTokens)
          if (Number.isFinite(tokens)) turnTokenMap.set(mainTurn, (turnTokenMap.get(mainTurn) ?? 0) + tokens)
        }
      }
      for (const cost of turnMap.values()) {
        if (cost > 0) {
          turnCosts.push(cost)
          if (includeSignals) historySignals.maxTurnCostCny = Math.max(historySignals.maxTurnCostCny, cost)
        }
      }
      if (includeSignals) {
        for (const tokens of turnTokenMap.values()) {
          if (tokens > 0) historySignals.maxTurnTokens = Math.max(historySignals.maxTurnTokens, tokens)
        }
      }
      let sessionCost = 0
      let sessionTokens = 0
      for (const member of members) {
        const cost = Number(member.analysis.totals?.costCny)
        if (Number.isFinite(cost)) sessionCost += cost
        const tokens = Number(member.analysis.totals?.totalTokens)
        if (Number.isFinite(tokens)) sessionTokens += tokens
      }
      if (sessionCost > 0) {
        sessionCosts.push(sessionCost)
        if (includeSignals) historySignals.maxSessionCostCny = Math.max(historySignals.maxSessionCostCny, sessionCost)
      }
      if (includeSignals && sessionTokens > 0) {
        historySignals.maxSessionTokens = Math.max(historySignals.maxSessionTokens, sessionTokens)
      }
    }
    for (const node of countedNodes) {
      if (node.depth <= 0) continue
      const calls = Number(node.analysis.totals?.calls)
      const cost = Number(node.analysis.totals?.costCny)
      if (Number.isFinite(calls) && calls > 0) childCalls.push(calls)
      if (Number.isFinite(cost) && cost > 0) childCosts.push(cost)
    }
    return {
      sessions: nodes.length,
      roots: roots.length,
      children: nodes.length - roots.length,
      orphans,
      totalCostCny: Math.round(totalCostCny * 10000) / 10000,
      samples: { turnCosts, sessionCosts, childCalls, childCosts },
      ...(includeSignals ? { signals: historySignals } : {}),
    }
  }

  /** Derive human-friendly limits from the user's actual spend percentiles. */
  computeSmartThresholds(samples = {}) {
    const numeric = values => (Array.isArray(values) ? values : [])
      .filter(value => typeof value === 'number' && Number.isFinite(value) && value > 0)
      .sort((left, right) => left - right)
    const turns = numeric(samples.turnCosts)
    const sessions = numeric(samples.sessionCosts)
    const childrenCalls = numeric(samples.childCalls)
    const childrenCosts = numeric(samples.childCosts)
    const pct = (values, ratio) => percentileSorted(values, ratio)

    const turnWarnCny = turns.length > 0 ? niceThreshold(pct(turns, 0.95)) : DEFAULT_SETTINGS.turnWarnCny
    const turnStopCny = turns.length > 0
      ? niceThreshold(Math.max(pct(turns, 0.99), turnWarnCny * 1.5))
      : DEFAULT_SETTINGS.turnStopCny
    const sessionWarnCny = turns.length > 0 ? Math.max(5, niceThreshold(turnWarnCny * 8)) : DEFAULT_SETTINGS.sessionWarnCny
    const sessionStopCny = turns.length > 0
      ? (sessions.length > 0
        ? niceThreshold(Math.max(pct(sessions, 0.9), sessionWarnCny * 2))
        : niceThreshold(Math.max(sessionWarnCny * 2, turnStopCny * 10)))
      : DEFAULT_SETTINGS.sessionStopCny
    const increaseThresholdCny = turns.length > 0
      ? Math.max(0.5, niceThreshold(turnWarnCny * 2))
      : DEFAULT_SETTINGS.increaseThresholdCny
    const subagentMaxCalls = childrenCalls.length > 0
      ? Math.max(8, Math.ceil(niceThreshold(pct(childrenCalls, 0.9)) / 5) * 5)
      : DEFAULT_SETTINGS.subagentMaxCalls
    const subagentWarnCny = childrenCosts.length > 0
      ? Math.max(0.1, niceThreshold(pct(childrenCosts, 0.9)))
      : DEFAULT_SETTINGS.subagentWarnCny
    const subagentStopCny = childrenCosts.length > 0
      ? Math.max(subagentWarnCny * 1.5, niceThreshold(Math.max(pct(childrenCosts, 0.95), subagentWarnCny * 1.5)))
      : DEFAULT_SETTINGS.subagentStopCny
    return {
      increaseThresholdCny,
      turnWarnCny,
      turnStopCny,
      sessionWarnCny,
      sessionStopCny,
      subagentMaxCalls,
      subagentWarnCny,
      subagentStopCny,
    }
  }

  /**
   * One-click smart preset: scan all local chats, set limits relative to the
   * user's spend and enable the protective control modes. Core protection is
   * deliberately preserved because it is a separate user toggle.
   */
  async applySmartMode() {
    const policy = this.settings.smartModeProfile ?? 'auto'
    // Manual keeps every user-entered number and operating mode. It still
    // switches the SmartECO flag and engine policy without scanning or
    // overwriting those values.
    if (policy === 'manual') {
      const saved = await this.saveSettingsInternal({
        settings: { ...this.settings, smartMode: true, dynamicProfile: true },
      }, { internal: true })
      const report = {
        version: 3, policy: 'manual', source: 'manual-preserved', appliedAt: Date.now(),
        scanned: null, thresholds: null,
      }
      this.smartReport = report
      try { await this.persist(this.smartReportFile, report) } catch { /* settings are already saved */ }
      return { settings: saved.settings, report }
    }
    let scan
    try {
      if (policy === 'auto') {
        // Use the incremental index for automatic mode so repeated switches
        // and startup scans do not re-read every unchanged log.
        const sessionsDir = this.sessionsDirectory()
        if (this.usageIndex.sessionsDir !== sessionsDir) this.usageIndex = new UsageIndex(sessionsDir)
        await this.usageIndex.scan({ sessionsDir })
        scan = this.aggregateSpendRecords(this.usageIndex.sessionsSync(), Date.now(), { includeSignals: true })
      } else {
        scan = this.scanSpendSessions(this.sessionsDirectory(), { includeSignals: true })
      }
    } catch (error) {
      throw new RemoteError('tokenForecast/smart-failed', `token-forecast: could not scan chats: ${String(error)}`, {})
    }
    if (scan.sessions === 0) {
      throw new RemoteError('tokenForecast/smart-unavailable', 'token-forecast: no local chat logs were found to calculate limits', {})
    }
    const thresholds = this.computeSmartThresholds(scan.samples)
    const derivedModes = policy === 'auto' && scan.signals !== undefined ? deriveSmartAutoModes(scan.signals) : null
    let saved
    try {
      const next = normalizeSettings({
        ...this.settings,
        smartMode: true,
        // Enabling SmartECO refreshes spend-derived thresholds. The adaptive
        // controller remains an explicit user choice and is never enabled here.
        dynamicProfile: true,
      }, false)
      saved = await this.saveSettingsInternal(
        { settings: publicSettings(next) },
        { smartThresholds: thresholds, smartAutoModes: derivedModes?.modes ?? null, internal: true },
      )
    } catch (error) {
      if (error instanceof RemoteError) throw error
      throw new RemoteError('tokenForecast/smart-failed', `token-forecast: could not apply smart preset: ${String(error)}`, {})
    }
    if (saved.settings.smartMode === true && saved.settings.smartModeProfile !== 'manual'
      && saved.settings.subagentPeakPolicy !== 'deny'
      && !this.smartManualOverrides.includes('subagentPeakPolicy')) {
      try {
        saved = await this.saveSettingsInternal({
          settings: { ...saved.settings, subagentPeakPolicy: 'deny' },
        }, { internal: true })
      } catch (error) {
        throw new RemoteError('tokenForecast/smart-failed', `token-forecast: could not save peak subagent policy: ${String(error?.message ?? error)}`, {})
      }
    }
    const report = {
      version: 3,
      policy,
      source: policy === 'auto' ? 'spend-history' : 'policy-preset',
      appliedAt: Date.now(),
      scanned: {
        sessions: scan.sessions,
        roots: scan.roots,
        children: scan.children,
        orphans: scan.orphans,
        turnSamples: scan.samples.turnCosts.length,
        sessionSamples: scan.samples.sessionCosts.length,
        childCallSamples: scan.samples.childCalls.length,
        childCostSamples: scan.samples.childCosts.length,
        totalCostCny: scan.totalCostCny,
      },
      thresholds: {
        increaseThresholdCny: saved.settings.increaseThresholdCny,
        turnWarnCny: saved.settings.turnWarnCny,
        turnStopCny: saved.settings.turnStopCny,
        sessionWarnCny: saved.settings.sessionWarnCny,
        sessionStopCny: saved.settings.sessionStopCny,
        subagentMaxCalls: saved.settings.subagentMaxCalls,
        subagentWarnCny: saved.settings.subagentWarnCny,
        subagentStopCny: saved.settings.subagentStopCny,
      },
      autoModes: derivedModes?.modes ?? null,
      autoModeEvidence: derivedModes?.evidence ?? null,
      autoModeDirectives: derivedModes?.directives ?? null,
    }
    this.smartReport = report
    try {
      await this.persist(this.smartReportFile, report)
    } catch { /* settings are already applied; the report is informational */ }
    return { settings: saved.settings, report }
  }

  /* --------------------- dynamic SmartECO thresholds --------------------- */

  /** Which persisted policy is eligible for spend-derived automatic thresholds. */
  dynamicThresholdsWhyNot() {
    if (this.disposed) return 'disposed'
    if (this.settings.smartMode !== true) return 'smart-mode-off'
    if (this.settings.smartModeProfile !== 'auto') return 'policy-not-auto'
    if (this.settings.dynamicProfile !== true) return 'dynamic-off'
    if (this.dynamicRecalcInFlight) return 'busy'
    return null
  }

  /** Record new local usage and schedule a debounced recalculation. */
  noteUsageEvent() {
    this.usageEventSeq += 1
    if (this.dynamicThresholdsWhyNot() !== null) return
    if (Date.now() - this.dynamicRecalcAt < DYNAMIC_MIN_INTERVAL_MS) {
      // Advance the tracker so the next event after the minimum interval starts a run.
      const delay = Math.max(DYNAMIC_DEBOUNCE_MS, DYNAMIC_MIN_INTERVAL_MS - (Date.now() - this.dynamicRecalcAt))
      this.scheduleDynamicRecalc(delay)
      return
    }
    this.scheduleDynamicRecalc(DYNAMIC_DEBOUNCE_MS)
  }

  /** Debounced, serialized recalculation scheduled on the Host event loop. */
  scheduleDynamicRecalc(delayMs = DYNAMIC_DEBOUNCE_MS) {
    if (this.disposed) return
      if (this.dynamicRecalcTimer !== null) {
        clearTimeout(this.dynamicRecalcTimer)
        this.dynamicRecalcTimer = null
      }
      if (this.usageTimer !== null && this.usageTimer !== undefined) {
        clearInterval(this.usageTimer)
        this.usageTimer = null
      }
    if (this.dynamicThresholdsWhyNot() !== null) return false
    const wait = Number.isFinite(delayMs) && delayMs >= 0 ? delayMs : DYNAMIC_DEBOUNCE_MS
    const timer = setTimeout(() => {
      this.dynamicRecalcTimer = null
      void this.refreshDynamicThresholds().catch(() => undefined)
    }, wait)
    if (typeof timer.unref === 'function') timer.unref()
    this.dynamicRecalcTimer = timer
  }

  /** Re-scan incrementally and apply spend-derived thresholds on an idle boundary. */
  async refreshDynamicThresholds() {
    if (this.dynamicThresholdsWhyNot() !== null) return null
    this.dynamicRecalcInFlight = true
    this.dynamicRecalcPromise = (async () => {
      try {
        const sessionsDir = this.sessionsDirectory()
        if (this.usageIndex.sessionsDir !== sessionsDir) this.usageIndex = new UsageIndex(sessionsDir)
        await this.usageIndex.scan({ sessionsDir })
        const scan = this.aggregateSpendRecords(this.usageIndex.sessionsSync(), Date.now())
        if (scan.sessions === 0) return null
        const thresholds = this.normalizeSmartThresholds(this.computeSmartThresholds(scan.samples))
        const locked = new Set(this.smartManualOverrides)
        if (this.settings.subagentsEnabled === false) {
          for (const key of SUBAGENT_CONTROL_FIELDS) locked.add(key)
        }
        const applicable = Object.fromEntries(
          Object.entries(thresholds).filter(([key]) => !locked.has(key)),
        )
        const next = { ...this.settings, ...applicable }
        const changed = SMART_NUMERIC_FIELDS.some(key => next[key] !== this.settings[key])
        const now = Date.now()
        this.dynamicRecalcAt = now
        if (changed) {
          this.settings = normalizeSettings(next, false)
          try { await this.persistSettings() } catch { /* settings remain effective in memory */ }
        }
        const report = {
          version: 3,
          policy: 'auto',
          source: 'dynamic-spend',
          appliedAt: now,
          scanned: {
            sessions: scan.sessions,
            roots: scan.roots,
            children: scan.children,
            orphans: scan.orphans,
            turnSamples: scan.samples.turnCosts.length,
            sessionSamples: scan.samples.sessionCosts.length,
            childCallSamples: scan.samples.childCalls.length,
            childCostSamples: scan.samples.childCosts.length,
            totalCostCny: scan.totalCostCny,
            changedFiles: this.usageIndex.lastStats.changed,
          },
          thresholds: {
            increaseThresholdCny: this.settings.increaseThresholdCny,
            turnWarnCny: this.settings.turnWarnCny,
            turnStopCny: this.settings.turnStopCny,
            sessionWarnCny: this.settings.sessionWarnCny,
            sessionStopCny: this.settings.sessionStopCny,
            subagentMaxCalls: this.settings.subagentMaxCalls,
            subagentWarnCny: this.settings.subagentWarnCny,
            subagentStopCny: this.settings.subagentStopCny,
          },
        }
        this.smartReport = report
        try { await this.persist(this.smartReportFile, report) } catch { /* report is informational */ }
        return report
      } catch {
        return null
      } finally {
        this.dynamicRecalcInFlight = false
      }
    })()
    try {
      return await this.dynamicRecalcPromise
    } finally {
      this.dynamicRecalcPromise = null
    }
  }

  /** Bound spend-derived thresholds so outliers cannot produce unwieldy limits. */
  normalizeSmartThresholds(thresholds) {
    const result = { ...thresholds }
    const round = value => Math.max(0.01, Math.round(value * 10000) / 10000)
    for (const key of ['increaseThresholdCny', 'turnWarnCny', 'turnStopCny', 'sessionWarnCny', 'sessionStopCny', 'subagentWarnCny', 'subagentStopCny']) {
      if (Number.isFinite(result[key])) result[key] = round(result[key])
    }
    if (Number.isFinite(result.subagentMaxCalls)) result.subagentMaxCalls = Math.max(1, Math.round(result.subagentMaxCalls))
    return result
  }

  /* ----------------------------- persistence ----------------------------- */

  persist(file, value) {
    const task = this.writeQueue.then(() => writeJsonAtomic(file, value))
    this.writeQueue = task.catch(() => undefined)
    return task
  }

  persistSettings() {
    return this.persist(this.settingsFile, { version: SETTINGS_VERSION, settings: publicSettings(this.settings) })
  }

  persistSmartManualOverrides() {
    return this.persist(this.smartOverridesFile, {
      version: 1,
      fields: normalizeSmartManualOverrides(this.smartManualOverrides),
    })
  }

  persistChronology() {
    const sessions = {}
    for (const [sessionId, entries] of this.chronology) sessions[sessionId] = entries
    return this.persist(this.chronologyFile, { version: 1, sessions })
  }

  /* -------------------------- holiday calendar --------------------------- */

  chineseYearAt(timeMs = Date.now()) {
    return new Date(timeMs + 8 * 60 * 60 * 1000).getUTCFullYear()
  }

  /**
   * Fetch one year of Chinese statutory holidays. Two independent public
   * mirrors are tried in order; the caller falls back to cache/bundled data.
   * @param {number} year calendar year in Beijing time.
   * @returns {Promise<Record<string, string>|null>}
   */
  async fetchHolidayYear(year) {
    const sources = [
      { url: `https://timor.tech/api/holiday/year/${year}`, parse: parseTimorHolidays },
      { url: `https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/${year}.json`, parse: parseHolidayCn },
    ]
    for (const source of sources) {
      try {
        const response = await fetch(source.url, {
          headers: { accept: 'application/json', 'user-agent': 'dsh-token-forecast/1.0' },
          signal: AbortSignal.timeout(6000),
        })
        if (!response.ok) continue
        const payload = await response.json()
        const map = source.parse(payload, year)
        if (map !== null && Object.keys(map).length > 0) return map
      } catch { /* try the next mirror */ }
    }
    return null
  }

  /**
   * Refresh the holiday calendar from the internet. Runs once at DSH start,
   * again every six hours, and only after the cached copy is older than a day.
   * Any network failure keeps the cached or bundled calendar in place.
   */
  async refreshHolidayCalendar(options = {}) {
    if (this.disposed) return
    const now = Date.now()
    const year = this.chineseYearAt(now)
    const targetYears = [year - 1, year, year + 1]
    const staleMs = 24 * 60 * 60 * 1000
    if (this.holidayRefresh !== null) return this.holidayRefresh
    const lastFetched = this.holidayMeta.fetchedAt
    const fresh = lastFetched !== null && now - lastFetched < staleMs
    if (!options.force && fresh && targetYears.every(target => this.holidayCalendar[target] !== undefined)) return
    const task = (async () => {
      this.holidayMeta = { ...this.holidayMeta, checkedAt: now }
      const fetched = {}
      let anySuccess = false
      let anyAttempt = false
      let lastError = null
      for (const target of targetYears) {
        if (!options.force && fresh && this.holidayCalendar[target] !== undefined) continue
        anyAttempt = true
        const map = await this.fetchHolidayYear(target)
        if (map !== null) {
          fetched[target] = map
          anySuccess = true
        } else {
          lastError = 'holiday calendar is unavailable'
        }
      }
      if (anySuccess) {
        this.holidayCalendar = mergeHolidayYears(this.holidayCalendar, fetched)
        setHolidayCalendar(this.holidayCalendar)
        this.holidayMeta = { source: 'network', fetchedAt: now, checkedAt: now, error: null }
        try {
          await writeJsonAtomic(this.holidayFile, { version: 1, fetchedAt: now, checkedAt: now, years: fetched })
        } catch { /* the in-memory calendar still works */ }
      } else if (anyAttempt) {
        this.holidayMeta = { ...this.holidayMeta, checkedAt: now, error: lastError ?? 'holiday calendar is unavailable' }
      }
    })()
    this.holidayRefresh = task
    try { await task } finally { if (this.holidayRefresh === task) this.holidayRefresh = null }
  }

  /* ------------------------------- balance ------------------------------- */

  /**
   * Refresh the DeepSeek Platform balance. Only CNY wallets are supported;
   * normal (recharge) and bonus wallets are summed into the available total.
   */
  async getBalanceSnapshot(force = false) {
    const now = Date.now()
    const age = this.balance.updatedAt === null ? Infinity : now - this.balance.updatedAt
    const ttl = this.balance.status === 'ready' ? BALANCE_TTL_MS : BALANCE_FAILED_TTL_MS
    if (!force && this.balance.status !== 'idle' && age < ttl) return this.balance
    if (this.balanceInFlight !== null) {
      if (!force) return this.balanceInFlight
      // A new message must not inherit a stale pre-message request. Wait before
      // querying again so an older reply cannot overwrite it.
      try { await this.balanceInFlight } catch { /* the following refresh reports its own state */ }
    }
    const previous = this.balance
    const task = (async () => {
      try {
        const account = this.ctx.deepseekAccount
        if (account === undefined || typeof account.getBalance !== 'function') {
          this.balance = { status: 'failed', totalCny: previous.totalCny, rechargeCny: previous.rechargeCny, bonusCny: previous.bonusCny, updatedAt: previous.updatedAt, error: 'Account balance service is unavailable' }
          return this.balance
        }
        const client = {
          version: process.env.DSH_CLIENT_VERSION || '0.3.0-rc.5',
          locale: 'ru-RU',
          timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
        }
        const outcome = await account.getBalance(client)
        if (outcome === null || outcome === undefined) {
          this.balance = { status: 'signed-out', totalCny: null, rechargeCny: null, bonusCny: null, updatedAt: null, error: null }
          return this.balance
        }
        if (outcome.status !== 'ready') {
          this.balance = { status: 'failed', totalCny: previous.totalCny, rechargeCny: previous.rechargeCny, bonusCny: previous.bonusCny, updatedAt: previous.updatedAt, error: 'Platform did not return the balance' }
          return this.balance
        }
        const normal = Array.isArray(outcome.value) ? outcome.value : []
        const bonus = Array.isArray(outcome.bonusWallets) ? outcome.bonusWallets : []
        const all = [...normal, ...bonus]
        const cny = all.filter(wallet => wallet?.currency === 'CNY')
        if (cny.length === 0 && all.length > 0) {
          this.balance = { status: 'unsupported', totalCny: null, rechargeCny: null, bonusCny: null, updatedAt: now, error: 'Only CNY wallets are supported' }
          return this.balance
        }
        const sum = (wallets) => wallets
          .filter(wallet => wallet?.currency === 'CNY')
          .reduce((total, wallet) => {
            const amount = Number(wallet.balance)
            return Number.isFinite(amount) ? total + amount : total
          }, 0)
        const rechargeCny = sum(normal)
        const bonusCny = sum(bonus)
        this.balance = { status: 'ready', totalCny: rechargeCny + bonusCny, rechargeCny, bonusCny, updatedAt: now, error: null }
        return this.balance
      } catch (error) {
        this.balance = { status: 'failed', totalCny: previous.totalCny, rechargeCny: previous.rechargeCny, bonusCny: previous.bonusCny, updatedAt: previous.updatedAt, error: String(error?.message ?? error) }
        return this.balance
      }
    })()
    this.balanceInFlight = task
    try { return await task } finally { if (this.balanceInFlight === task) this.balanceInFlight = null }
  }

  /* ------------------------------- session ------------------------------- */

  async sessionEvents(sessionId) {
    const live = this.ctx.sessions.get(sessionId)
    if (live !== undefined) return { events: live.snapshotEvents(), live }
    let observation
    try {
      observation = await this.ctx.sessionQuery.observeSession(sessionId)
    } catch (error) {
      if (error?.code === 'SESSION_QUERY_SESSION_NOT_FOUND') {
        throw new RemoteError('session/not-found', `session "${sessionId}" not found`, { sessionId })
      }
      throw error
    }
    try {
      return { events: observation.events, live: undefined }
    } finally {
      await releaseObservation(observation)
    }
  }

  async getAnalysis(sessionId, now) {
    const live = this.ctx.sessions.get(sessionId)
    if (live !== undefined) {
      const cached = this.analysisCache.get(sessionId)
      if (cached !== undefined && cached.seq === live.seq) return cached.analysis
      let events
      try { events = live.snapshotEvents() } catch { events = undefined }
      if (events !== undefined) {
        const analysis = analyzeSession(events, now, { excludeInherited: true })
        this.analysisCache.set(sessionId, { seq: live.seq, analysis })
        return analysis
      }
    }
    const loaded = await this.sessionEvents(sessionId)
    return analyzeSession(loaded.events, now, { excludeInherited: true })
  }

  contextTokensHint(sessionId, analysis) {
    const live = this.ctx.sessions.get(sessionId)
    if (live === undefined) return analysis.openTurn?.lastPromptTokens ?? undefined
    try {
      const pressure = this.ctx.tokenMeter.contextPressure(live)
      for (const key of ['projectedTokens', 'pressureTokens']) {
        const value = pressure?.[key]
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
      }
    } catch { /* fall through to measure */ }
    try {
      const measured = this.ctx.tokenMeter.measure(live)
      for (const key of ['totalTokens', 'surfaceTokens']) {
        const value = measured?.[key]
        if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value
      }
    } catch { /* heuristic fallback */ }
    return undefined
  }

  /* ------------------------------ subagents ------------------------------ */

  /** Analyze a local descendant Session, never counting an inherited fork prefix. */
  async getSubagentAnalysis(sessionId, now) {
    const live = this.ctx.sessions.get(sessionId)
    if (live !== undefined) {
      const cached = this.subagentAnalysisCache.get(sessionId)
      if (cached !== undefined && cached.key === `live:${live.seq}`) return cached.analysis
      let events
      try { events = live.snapshotEvents() } catch { events = undefined }
      if (events !== undefined) {
        const analysis = analyzeSession(events, now, { excludeInherited: true })
        this.subagentAnalysisCache.set(sessionId, { key: `live:${live.seq}`, analysis })
        return analysis
      }
    }
    const cached = this.subagentAnalysisCache.get(sessionId)
    if (cached?.cold === true) return cached.analysis
    const loaded = await this.sessionEvents(sessionId)
    const analysis = analyzeSession(loaded.events, now, { excludeInherited: true })
    this.subagentAnalysisCache.set(sessionId, { key: 'cold', cold: true, analysis })
    return analysis
  }

  /**
   * Discover the local descendants of a chat through the optional `subagents`
   * service. External children own no local Session and cannot be priced; they
   * are reported as unsupported instead of being silently invented.
   */
  async collectSubagents(rootSessionId, now) {
    const runtime = this.dshService('subagents')
    if (runtime === undefined || typeof runtime.listDescendants !== 'function') {
      return { supported: false, entries: [], localEntries: [], analyses: new Map(), errors: [] }
    }
    let rawEntries
    try {
      rawEntries = await runtime.listDescendants(rootSessionId)
    } catch (error) {
      return { supported: true, entries: [], localEntries: [], analyses: new Map(), errors: [`listDescendants: ${String(error?.message ?? error)}`] }
    }
    const entries = Array.isArray(rawEntries) ? rawEntries : []
    const errors = []
    for (const entry of entries) {
      if (entry.kind === 'diagnostic') errors.push(`${entry.id}: ${entry.reason}`)
    }
    const localEntries = entries.filter(entry => entry.kind === 'child' && entry.mode !== 'external' && entry.mode !== 'unknown')
    const analyses = new Map()
    for (const entry of localEntries) {
      try { analyses.set(entry.id, await this.getSubagentAnalysis(entry.id, now)) } catch (error) {
        errors.push(`${entry.id}: ${String(error?.message ?? error)}`)
      }
    }
    return { supported: true, entries, localEntries, analyses, errors }
  }

  /**
   * Sum descendant usage into the main Session total and into the main Turn
   * active when each child Turn started. Also build forecasts for children
   * whose own Turns are still open.
   */
  aggregateSubagents(mainAnalysis, subCtx, now) {
    const childTotal = emptyUsage()
    const attributed = new Map()
    const childrenByTurn = new Map()
    const activeForecasts = []
    const localIds = new Set(subCtx.localEntries.map(entry => entry.id))
    const localChildrenByParent = new Map()
    for (const entry of subCtx.entries) {
      if (entry.kind !== 'child' || !localIds.has(entry.id)) continue
      let siblings = localChildrenByParent.get(entry.parentId)
      if (siblings === undefined) { siblings = []; localChildrenByParent.set(entry.parentId, siblings) }
      siblings.push(entry.id)
    }
    const descendantCount = (id) => {
      let count = 0
      const stack = [...(localChildrenByParent.get(id) ?? [])]
      const seen = new Set()
      while (stack.length > 0) {
        const next = stack.pop()
        if (seen.has(next)) continue
        seen.add(next)
        count += 1
        stack.push(...(localChildrenByParent.get(next) ?? []))
      }
      return count
    }
    for (const entry of subCtx.localEntries) {
      const child = subCtx.analyses.get(entry.id)
      if (child === undefined) continue
      addUsageRecord(childTotal, child.totals)
      for (const turn of child.turns) {
        if (turn.usage.totalTokens <= 0 && turn.usage.costCny <= 0) continue
        const mainTurn = mainTurnForChildStart(mainAnalysis.turns, turn.startTime)
        if (mainTurn === null) continue
        let usage = attributed.get(mainTurn)
        if (usage === undefined) { usage = emptyUsage(); attributed.set(mainTurn, usage) }
        addUsageRecord(usage, turn.usage)
        let childIds = childrenByTurn.get(mainTurn)
        if (childIds === undefined) { childIds = new Set(); childrenByTurn.set(mainTurn, childIds) }
        childIds.add(entry.id)
      }
      const childForecast = buildForecast({
        analysis: child,
        contextTokensHint: this.contextTokensHint(entry.id, child),
        // Nested local children already exist, so the parent's reserve for
        // potential grandchildren shrinks; their real forecast is added separately.
        observedSubagents: descendantCount(entry.id),
        now,
      })
      if (childForecast !== null) {
        activeForecasts.push({
          ...describeSubagentEntry(entry),
          attributedTurn: mainTurnForChildStart(mainAnalysis.turns, childForecast.startedAt),
          forecast: childForecast,
        })
      }
    }
    const entries = subCtx.entries.map(entry => entry.kind === 'diagnostic'
      ? { ...describeSubagentEntry(entry), diagnostic: true }
      : describeSubagentEntry(entry))
    const externalCount = entries.filter(entry => entry.mode === 'external').length
    const diagnosticCount = entries.filter(entry => entry.diagnostic === true).length
    const localCount = subCtx.localEntries.length
    const summary = {
      supported: subCtx.supported,
      total: entries.length,
      local: localCount,
      external: externalCount,
      diagnostics: diagnosticCount,
      // `activity: running` from DSH only means a resident Session; an actual
      // open child Turn is what matters for the live subagent forecast.
      active: activeForecasts.length,
      activeForecasts: activeForecasts.length,
      sessionCostCny: childTotal.costCny,
      sessionTokens: childTotal.totalTokens,
      sessionCalls: childTotal.calls,
      entries: entries.slice(0, 40),
      errors: subCtx.errors.slice(0, 10),
    }
    return { childTotal, attributed, childrenByTurn, activeForecasts, summary }
  }

  /* --------------------------- control metrics --------------------------- */

  /**
   * Build the read-only "Контроль" metrics and active soft warnings. No model
   * call or network request is made here.
   */
  buildControlMetrics(sessionId, analysis, subCtx, aggregation, aggregateSession, tariffClock, now) {
    const settings = applyEffectiveControls(this.settings)
    const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
    let pressureTokens = null
    let projectedTokens = null
    let contextWindow = null
    const live = this.ctx.sessions.get(sessionId)
    if (live !== undefined) {
      try {
        const pressure = this.ctx.tokenMeter.contextPressure(live)
        if (pressure !== null && typeof pressure === 'object') {
          pressureTokens = positive(pressure.pressureTokens)
          projectedTokens = positive(pressure.projectedTokens)
          contextWindow = positive(pressure.contextWindow)
        }
      } catch { /* metrics are best-effort */ }
      if (pressureTokens === null && projectedTokens === null) {
        try {
          const measured = this.ctx.tokenMeter.measure(live)
          pressureTokens = positive(measured?.totalTokens)
          projectedTokens = positive(measured?.surfaceTokens)
        } catch { /* metrics are best-effort */ }
      }
    }
    const usedTokens = pressureTokens ?? projectedTokens ?? positive(analysis.lastStep?.inputTokens)
    const ratio = usedTokens !== null && contextWindow !== null ? usedTokens / contextWindow : null
    const context = {
      usedTokens,
      pressureTokens,
      projectedTokens,
      contextWindow,
      ratio,
      warnRatio: settings.contextWarnRatio,
      compactRatio: settings.contextCompactRatio,
      warn: settings.compactMode !== 'off' && ratio !== null && ratio >= settings.contextWarnRatio,
      compactDue: settings.compactMode !== 'off' && ratio !== null && ratio >= settings.contextCompactRatio,
      builtinAutoNote: 'dsh-compaction-basic',
    }

    const lastStep = analysis.lastStep === null || analysis.lastStep === undefined ? null : { ...analysis.lastStep }
    const steps = {
      lastStep,
      lastCostCny: lastStep?.costCny ?? null,
      lastTokens: lastStep?.totalTokens ?? null,
      averageCostCny: typeof analysis.statistics?.averageStepCostCny === 'number' ? analysis.statistics.averageStepCostCny : null,
      calls: analysis.totals.calls,
    }
    const cache = {
      hitRatio: typeof analysis.cacheStats?.hitRatio === 'number' ? analysis.cacheStats.hitRatio : analysis.statistics?.cacheHitRatio ?? null,
      readTokens: analysis.totals.cacheReadTokens,
      missTokens: analysis.totals.uncachedInputTokens,
      writeTokens: analysis.totals.cacheWriteTokens,
      outputTokens: analysis.totals.outputTokens,
    }

    const currentTurn = analysis.openTurn ?? (analysis.turns.length > 0 ? analysis.turns[analysis.turns.length - 1] : null)
    const childTurn = currentTurn !== null ? aggregation.attributed.get(currentTurn.turn) : undefined
    const turnCostCny = (currentTurn?.usage?.costCny ?? 0) + (childTurn?.costCny ?? 0)
    const turnTokens = (currentTurn?.usage?.totalTokens ?? 0) + (childTurn?.totalTokens ?? 0)
    const sessionCostCny = aggregateSession.costCny ?? 0
    const sessionTokens = aggregateSession.totalTokens ?? 0
    // Notifications are a user-owned concern. A previously saved "warn"
    // enforcement value must not silently switch an alert back on; only the
    // dedicated notification switches (in the Forecast tab) control visibility.
    const alertVisible = flag => flag !== false
    const budgets = {
      mode: settings.budgetMode,
      turn: {
        turn: currentTurn?.turn ?? null,
        costCny: turnCostCny,
        warnCny: settings.turnWarnCny,
        stopCny: settings.turnStopCny,
        warn: alertVisible(settings.notifyTurnBudget) && settings.turnWarnCny > 0 && turnCostCny >= settings.turnWarnCny,
        alert: settings.turnWarnCny > 0 && turnCostCny >= settings.turnWarnCny,
        notify: alertVisible(settings.notifyTurnBudget),
      },
      session: {
        costCny: sessionCostCny,
        warnCny: settings.sessionWarnCny,
        stopCny: settings.sessionStopCny,
        warn: alertVisible(settings.notifySessionBudget) && settings.sessionWarnCny > 0 && sessionCostCny >= settings.sessionWarnCny,
        alert: settings.sessionWarnCny > 0 && sessionCostCny >= settings.sessionWarnCny,
        notify: alertVisible(settings.notifySessionBudget),
      },
      tokens: {
        enabled: settings.tokenLimitsEnabled,
        turnTokens,
        sessionTokens,
        turnWarn: settings.tokenLimitsEnabled && settings.turnStopTokens > 0 && turnTokens >= settings.turnStopTokens,
        sessionWarn: settings.tokenLimitsEnabled && settings.sessionStopTokens > 0 && sessionTokens >= settings.sessionStopTokens,
      },
    }

    const children = subCtx.localEntries.map(entry => {
      const child = subCtx.analyses.get(entry.id)
      const calls = child?.totals?.calls ?? 0
      const costCny = child?.totals?.costCny ?? 0
      return {
        id: entry.id,
        name: entry.name ?? entry.label ?? entry.id,
        calls,
        costCny,
        active: entry.activity === 'running',
        overCalls: settings.subagentMaxCalls > 0 && calls >= settings.subagentMaxCalls,
        warnCost: settings.subagentWarnCny > 0 && costCny >= settings.subagentWarnCny,
      }
    })
    const subagents = {
      supported: aggregation.summary.supported,
      total: aggregation.summary.total,
      active: aggregation.summary.active,
      local: aggregation.summary.local,
      external: aggregation.summary.external,
      maxCalls: settings.subagentMaxCalls,
      warnCny: settings.subagentWarnCny,
      stopCny: settings.subagentStopCny,
      peakPolicy: settings.subagentPeakPolicy,
      enabled: settings.subagentsEnabled !== false,
      peakNow: tariffClock.band === 'peak',
      peakWarn: settings.notifySubagentPeak !== false && settings.subagentPeakPolicy !== 'deny' && tariffClock.band === 'peak',
      children,
    }

    const loopWarn = settings.notifyLoop !== false && analysis.loop.currentStreak >= settings.loopRepeatThreshold
    const loop = {
      ...analysis.loop,
      threshold: settings.loopRepeatThreshold,
      policy: settings.loopPolicy,
      notify: settings.notifyLoop !== false,
      warn: loopWarn,
    }
    const outputs = this.outputStats.get(sessionId) ?? { trimmed: 0, savedChars: 0, lastFile: null, lastTool: null, lastAt: null, lastOversize: null }
    const smart = {
      enabled: settings.smartMode === true,
      report: this.smartReport ?? null,
      manualOverrides: [...(this.smartManualOverrides ?? [])],
    }
    const stopped = this.stopNotices.get(sessionId) ?? null
    const handoff = this.handoffNotices.get(sessionId) ?? null

    const alerts = []
    const push = (id, kind, data, tone = 'warn') => alerts.push({ id, kind, tone, data })
    if (budgets.turn.warn) {
      push(`budget-turn-${budgets.turn.turn ?? 'last'}`, 'budgetTurn', {
        costCny: budgets.turn.costCny, limitCny: budgets.turn.warnCny, stopCny: budgets.turn.stopCny, turn: budgets.turn.turn,
      })
    }
    if (budgets.session.warn) {
      push('budget-session', 'budgetSession', {
        costCny: budgets.session.costCny, limitCny: budgets.session.warnCny, stopCny: budgets.session.stopCny,
      })
    }
    if (budgets.tokens.turnWarn) push(`budget-turn-tokens-${budgets.turn.turn ?? 'last'}`, 'budgetTurnTokens', { tokens: budgets.tokens.turnTokens, limit: settings.turnStopTokens })
    if (budgets.tokens.sessionWarn) push('budget-session-tokens', 'budgetSessionTokens', { tokens: budgets.tokens.sessionTokens, limit: settings.sessionStopTokens })
    // User-owned notification switches: they are independent from SmartECO
    // rules and from the policy numbers. Only the visible alert is suppressed.
    if (context.warn && settings.notifyContextPressure) {
      push(context.compactDue ? 'context-compact' : 'context-high', 'contextHigh', {
        usedTokens: context.usedTokens, contextWindow: context.contextWindow, ratio: context.ratio,
        warnRatio: context.warnRatio, compactRatio: context.compactRatio, compactDue: context.compactDue,
      })
    }
    if (loopWarn) {
      push(`loop-${analysis.loop.currentSeq ?? 'last'}`, 'loop', {
        count: analysis.loop.currentStreak, threshold: settings.loopRepeatThreshold, tool: analysis.loop.currentName ?? 'tool', notify: settings.notifyLoop !== false,
      })
    }
    for (const child of children) {
      if (child.overCalls) push(`subagent-calls-${child.id}`, 'subagentCalls', { name: child.name, calls: child.calls, limit: settings.subagentMaxCalls })
      if (child.warnCost) push(`subagent-cost-${child.id}`, 'subagentCost', { name: child.name, costCny: child.costCny, limitCny: settings.subagentWarnCny })
    }
    if (subagents.peakWarn) push(`subagent-peak-${tariffClock.windowStartAt ?? 'now'}`, 'subagentPeak', {})
    if (stopped !== null) push(`stopped-${stopped.kind}`, 'stopped', stopped, 'error')
    if (handoff !== null) push(`handoff-${handoff.id}`, 'handoff', handoff, 'warn')

    return {
      generatedAt: now,
      context,
      steps,
      cache,
      topOutputs: analysis.topToolOutputs,
      loop,
      budgets,
      subagents,
      smart,
      coreMode: this.isCoreActive(sessionId),
      stopped,
      handoff,
      outputs,
      alerts,
    }
  }

  /* --------------------------- smart context ----------------------------- */

  smartContextSessionsMap() {
    if (this.smartContextSessions === undefined || this.smartContextSessions === null) this.smartContextSessions = new Map()
    return this.smartContextSessions
  }

  smartContextInjectionsMap() {
    if (this.smartContextInjections === undefined || this.smartContextInjections === null) this.smartContextInjections = new Map()
    return this.smartContextInjections
  }

  smartContextFilePath() {
    return typeof this.smartContextFile === 'string' && this.smartContextFile.length > 0
      ? this.smartContextFile
      : join(this.dataDir ?? '.', 'smart-context.json')
  }

  persistSmartContext() {
    const sessions = {}
    for (const [sessionId, record] of this.smartContextSessionsMap()) {
      if (record !== null && typeof record === 'object') sessions[sessionId] = record
    }
    const value = { version: 1, sessions }
    try {
      if (typeof this.persist === 'function' && this.writeQueue !== undefined) return this.persist(this.smartContextFilePath(), value)
    } catch { /* fall through to a direct atomic write */ }
    return writeJsonAtomic(this.smartContextFilePath(), value)
  }

  saveSmartContextSoon() {
    try {
      const task = this.persistSmartContext()
      if (task && typeof task.catch === 'function') task.catch(() => undefined)
    } catch { /* best-effort */ }
  }

  pruneSmartContextSessions() {
    const map = this.smartContextSessionsMap()
    if (map.size <= 200) return
    const kept = [...map.entries()]
      .sort((a, b) => Number(b[1]?.updatedAt ?? 0) - Number(a[1]?.updatedAt ?? 0))
      .slice(0, 200)
    map.clear()
    for (const [sessionId, record] of kept) map.set(sessionId, record)
  }

  smartContextAutoGoal(analysis) {
    const messages = Array.isArray(analysis?.humanMessages) ? analysis.humanMessages : []
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const raw = typeof messages[index]?.prompt === 'string' ? messages[index].prompt.trim() : ''
      if (raw.length === 0 || raw.startsWith('/')) continue
      if (/^(продолжай|продолжи|дальше|continue|go on|ok|ок)[.!?…]*$/i.test(raw)) continue
      return raw.slice(0, 1000)
    }
    return ''
  }

  smartContextGoalRecord(sessionId, analysis) {
    const map = this.smartContextSessionsMap()
    const existing = map.get(sessionId)
    if (existing?.source === 'user' && typeof existing.goal === 'string' && existing.goal.length > 0) {
      return { goal: existing.goal, source: 'user', updatedAt: Number.isFinite(existing.updatedAt) ? existing.updatedAt : 0 }
    }
    if (analysis === undefined || analysis === null) {
      const goal = typeof existing?.goal === 'string' ? existing.goal : ''
      return { goal, source: 'auto', updatedAt: Number.isFinite(existing?.updatedAt) ? existing.updatedAt : 0 }
    }
    const auto = this.smartContextAutoGoal(analysis)
    const changed = !existing || existing.source !== 'auto' || existing.goal !== auto
    let record = existing
    if (changed) {
      const previousGoal = typeof existing?.goal === 'string' ? existing.goal : ''
      record = { ...(existing ?? {}), goal: auto, source: 'auto', updatedAt: Date.now() }
      if (previousGoal !== auto) {
        record.lastInjection = null
        this.smartContextInjectionsMap().delete(sessionId)
      }
      map.set(sessionId, record)
      this.pruneSmartContextSessions()
      this.saveSmartContextSoon()
    }
    return { goal: auto, source: 'auto', updatedAt: record.updatedAt }
  }

  async currentSmartContextSelection(sessionId, analysis) {
    try {
      const agents = this.dshService('agents')
      const agent = agents?.get?.(sessionId)
      const liveSelection = agent?.model?.current?.()
      if (liveSelection && typeof liveSelection.provider === 'string' && typeof liveSelection.model === 'string') {
        return {
          provider: liveSelection.provider,
          model: liveSelection.model,
          ...(typeof liveSelection.reasoningEffort === 'string' && liveSelection.reasoningEffort.length > 0
            ? { reasoningEffort: liveSelection.reasoningEffort }
            : {}),
        }
      }
    } catch { /* optional service */ }
    const recorded = analysis?.lastModelSelection
    if (recorded && typeof recorded.provider === 'string' && typeof recorded.model === 'string') {
      return {
        provider: recorded.provider,
        model: recorded.model,
        ...(typeof recorded.reasoningEffort === 'string' && recorded.reasoningEffort.length > 0
          ? { reasoningEffort: recorded.reasoningEffort }
          : {}),
      }
    }
    try {
      const defaults = this.dshService('agentDefaultModel')
      const fallback = defaults?.currentSelection?.()
      if (fallback && typeof fallback.provider === 'string' && typeof fallback.model === 'string') {
        return {
          provider: fallback.provider,
          model: fallback.model,
          ...(typeof fallback.reasoningEffort === 'string' && fallback.reasoningEffort.length > 0
            ? { reasoningEffort: fallback.reasoningEffort }
            : {}),
        }
      }
    } catch { /* optional service */ }
    return null
  }

  async smartContextCatalog() {
    const now = Date.now()
    if (this.smartContextCatalogCache && now - this.smartContextCatalogCache.at < 5000) return this.smartContextCatalogCache.value
    let catalog = null
    try {
      const controller = this.dshService('modelController')
      if (controller !== undefined && controller !== null && typeof controller.catalog === 'function') catalog = await controller.catalog()
    } catch { catalog = null }
    this.smartContextCatalogCache = { at: now, value: catalog }
    return catalog
  }

  findSmartContextModel(catalog, selection) {
    const groups = Array.isArray(catalog?.groups) ? catalog.groups : []
    if (groups.length === 0 || selection === null) return null
    const matchingGroup = groups.find(group => group?.id === selection.provider)
    const preferred = matchingGroup?.models?.find(model => model?.id === selection.model)
    if (preferred) return { provider: matchingGroup.id, model: preferred }
    for (const group of groups) {
      const found = group?.models?.find(model => model?.id === selection.model)
      if (found) return { provider: group.id, model: found }
    }
    return null
  }

  smartContextEffortRank(id, efforts) {
    const key = typeof id === 'string' ? id.toLowerCase() : ''
    const known = { none: 0, off: 0, minimal: 1, low: 2, medium: 3, high: 4, xhigh: 5, max: 6, ultra: 7 }
    if (Object.prototype.hasOwnProperty.call(known, key)) return known[key]
    const index = Array.isArray(efforts) ? efforts.findIndex(effort => effort?.id === id) : -1
    return 20 + (index >= 0 ? index : 10)
  }

  smartContextClassify(text) {
    const value = typeof text === 'string' ? text.trim() : ''
    if (value.length === 0) return { complexity: 'none', reasonCode: 'no-text' }
    const lower = value.toLowerCase()
    const words = value.split(/\s+/).filter(Boolean).length
    const codeBlocks = (value.match(/```/g) ?? []).length
    const fileMentions = (value.match(/\b[\w./\\-]+\.(?:js|mjs|cjs|ts|tsx|jsx|json|py|md|ps1|bat|cmd|cs|java|go|rs|cpp|c|h|css|html|yml|yaml|sh|sql|xml|toml)\b/gi) ?? []).length
    const items = (value.match(/(?:^|\n)\s*(?:\d+[.)]|[-*•])\s+/g) ?? []).length
    const strongComplex = /(баг|ошибк|исправ|найди причин|отлад|архитектур|рефактор|спроектир|докаж|доказательств|проанализир|исследуй|оптимизир|перепиши|внедр|реализуй|мигрир|разбер|многошаг|сравни|объясни подробно|debug|root cause|refactor|architect|design|prove|analy[sz]e|implement|migrate|investigate|optimi[sz]e)/i
    const veryComplex = /(найди причин|root cause|архитектур|рефактор|спроектир|докаж|доказательств|проанализир|исследуй|оптимизир|внедр|реализуй|мигрир|отлад|debug|refactor|architect|design|prove|investigate|migrate)/i
    const simpleRequest = /(перевед|перескаж|сократи|формат|переимен|объясни простыми|что такое|как пишется|как перевести|summar|translat|rewrite|format|rename|what is|how do you spell)/i
    const strong = strongComplex.test(lower)
    const very = veryComplex.test(lower)
    const simpleWord = simpleRequest.test(lower)
    if (very || codeBlocks >= 2 || words > 120 || fileMentions >= 2 || items >= 4 || (strong && (words > 12 || codeBlocks > 0 || fileMentions > 0))) {
      return { complexity: 'complex', reasonCode: 'complex' }
    }
    if (words <= 18 && codeBlocks === 0 && fileMentions === 0 && !strong) return { complexity: 'simple', reasonCode: 'simple' }
    if (simpleWord && words <= 40 && codeBlocks === 0 && fileMentions === 0) return { complexity: 'simple', reasonCode: 'simple' }
    return { complexity: 'normal', reasonCode: 'normal' }
  }

  async buildSmartContextView(sessionId, analysis, draftText) {
    const goalRecord = this.smartContextGoalRecord(sessionId, analysis)
    const record = this.smartContextSessionsMap().get(sessionId) ?? {}
    const selection = await this.currentSmartContextSelection(sessionId, analysis)
    const catalog = await this.smartContextCatalog()
    const catalogModel = this.findSmartContextModel(catalog, selection)
    const efforts = Array.isArray(catalogModel?.model?.reasoning?.efforts)
      ? catalogModel.model.reasoning.efforts.filter(effort => typeof effort?.id === 'string' && effort.id.length > 0)
      : []
    const enabled = this.settings.smartContextEnabled === true
    const reasoningEnabled = this.settings.smartContextReasoning !== false
    const coreMode = this.isCoreActive(sessionId)
    const supported = Boolean(selection !== null && catalogModel !== null && efforts.length > 0)
    const defaultEffort = typeof catalogModel?.model?.reasoning?.defaultEffort === 'string' ? catalogModel.model.reasoning.defaultEffort : null
    const effectiveEffort = selection?.reasoningEffort ?? defaultEffort
    const effortName = id => {
      if (typeof id !== 'string' || id.length === 0) return null
      const found = efforts.find(effort => effort.id === id)
      return found?.name ?? id
    }
    const current = selection === null ? null : {
      provider: selection.provider,
      model: selection.model,
      reasoningEffort: effectiveEffort ?? null,
      reasoningEffortName: effortName(effectiveEffort),
    }
    const text = typeof draftText === 'string' && draftText.trim().length > 0 ? draftText.trim() : (goalRecord.goal ?? '')
    let recommendedEffort = null
    let complexity = 'none'
    let reasonCode = 'no-text'
    if (!supported) {
      reasonCode = selection === null || catalog === null ? 'unavailable' : 'unsupported'
    } else if (!enabled) {
      reasonCode = 'disabled'
    } else if (!reasoningEnabled) {
      reasonCode = 'reasoning-off'
    } else if (coreMode) {
      reasonCode = 'core'
    } else if (text.length === 0) {
      reasonCode = 'no-text'
    } else {
      const classification = this.smartContextClassify(text)
      complexity = classification.complexity
      reasonCode = classification.reasonCode
      const rank = id => this.smartContextEffortRank(id, efforts)
      if (classification.complexity === 'simple') {
        const sorted = [...efforts].sort((a, b) => rank(a.id) - rank(b.id))
        const lowest = sorted[0]
        if (lowest && (effectiveEffort === null || effectiveEffort === undefined || rank(lowest.id) < rank(effectiveEffort))) {
          recommendedEffort = { id: lowest.id, name: lowest.name ?? lowest.id }
          reasonCode = 'simple'
        } else {
          reasonCode = 'already-low'
        }
      } else if (classification.complexity === 'complex') {
        const high = efforts.find(effort => effort.id.toLowerCase() === 'high') ?? efforts.find(effort => effort.id.toLowerCase() === 'medium')
        if (high && (effectiveEffort === null || effectiveEffort === undefined || rank(high.id) > rank(effectiveEffort))) {
          recommendedEffort = { id: high.id, name: high.name ?? high.id }
          reasonCode = 'complex'
        } else {
          reasonCode = high ? 'already-high' : 'normal'
        }
      } else {
        reasonCode = 'normal'
      }
    }
    return {
      enabled,
      reasoningEnabled,
      contextProfile: this.optimizerPolicyFor(sessionId, text).contextProfile,
      optimizerProfile: this.optimizerPolicyFor(sessionId, text).profile,
      coreMode,
      supported,
      current,
      recommendedEffort,
      reasonCode,
      complexity,
      goal: goalRecord,
      goalAnchor: this.settings.smartContextGoalAnchor === true,
      maxInjectionsPerTurn: this.settings.smartContextMaxInjectionsPerTurn,
      lastAction: record.lastAction ?? null,
      lastInjection: record.lastInjection ?? null,
      effect: {
        reasoningTokens: analysis?.totals?.reasoningTokens ?? 0,
        outputTokens: analysis?.totals?.outputTokens ?? 0,
        lastStepReasoningTokens: typeof analysis?.lastStep?.reasoningTokens === 'number' ? analysis.lastStep.reasoningTokens : null,
      },
    }
  }

  async getSmartContext(request) {
    const sessionId = request?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) throw new RemoteError('gateway/bad-request', 'token-forecast: request needs sessionId', {})
    let analysis
    try { analysis = this.analysisSync(sessionId) } catch { analysis = undefined }
    if (analysis === undefined) {
      try { analysis = await this.getAnalysis(sessionId, Date.now()) } catch { analysis = undefined }
    }
    return this.buildSmartContextView(sessionId, analysis, request?.draft)
  }

  async applySmartContextEffort(request) {
    const sessionId = request?.sessionId
    const reasoningEffort = request?.reasoningEffort
    if (typeof sessionId !== 'string' || sessionId.length === 0 || typeof reasoningEffort !== 'string' || reasoningEffort.length === 0) {
      return { ok: false, error: 'smart-context-invalid' }
    }
    if (this.settings.smartContextEnabled !== true) return { ok: false, error: 'smart-context-disabled' }
    if (this.settings.smartContextReasoning === false) return { ok: false, error: 'smart-context-reasoning-off' }
    if (this.isCoreActive(sessionId)) return { ok: false, error: 'smart-context-core' }
    let analysis
    try { analysis = this.analysisSync(sessionId) } catch { analysis = undefined }
    if (analysis === undefined) {
      try { analysis = await this.getAnalysis(sessionId, Date.now()) } catch { analysis = undefined }
    }
    const selection = await this.currentSmartContextSelection(sessionId, analysis)
    if (selection === null) return { ok: false, error: 'smart-context-unavailable' }
    const catalog = await this.smartContextCatalog()
    const catalogModel = this.findSmartContextModel(catalog, selection)
    const efforts = Array.isArray(catalogModel?.model?.reasoning?.efforts)
      ? catalogModel.model.reasoning.efforts.filter(effort => typeof effort?.id === 'string' && effort.id.length > 0)
      : []
    if (!efforts.some(effort => effort.id === reasoningEffort)) return { ok: false, error: 'smart-context-unsupported-effort' }
    const controller = this.dshService('sessionController')
    if (controller === undefined || controller === null || typeof controller.selectModel !== 'function') return { ok: false, error: 'smart-context-unavailable' }
    const map = this.smartContextSessionsMap()
    const record = { ...(map.get(sessionId) ?? {}) }
    const previousEffort = selection.reasoningEffort ?? catalogModel?.model?.reasoning?.defaultEffort ?? null
    try {
      const result = await controller.selectModel({ sessionId, provider: selection.provider, model: selection.model, reasoningEffort })
      const selected = result?.selected ?? { provider: selection.provider, model: selection.model, reasoningEffort }
      const found = efforts.find(effort => effort.id === (selected.reasoningEffort ?? reasoningEffort))
      const normalized = {
        provider: typeof selected.provider === 'string' ? selected.provider : selection.provider,
        model: typeof selected.model === 'string' ? selected.model : selection.model,
        reasoningEffort: selected.reasoningEffort ?? reasoningEffort,
        reasoningEffortName: found?.name ?? (selected.reasoningEffort ?? reasoningEffort),
      }
      record.lastAction = { action: 'apply-effort', at: Date.now(), from: previousEffort, to: normalized.reasoningEffort, model: normalized.model }
      record.updatedAt = Date.now()
      map.set(sessionId, record)
      this.saveSmartContextSoon()
      return { ok: true, selected: normalized }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }

  async setSmartContextGoal(request) {
    const sessionId = request?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) return { ok: false, error: 'smart-context-invalid' }
    const map = this.smartContextSessionsMap()
    const record = { ...(map.get(sessionId) ?? {}) }
    const raw = request?.goal
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim().length === 0)) {
      let analysis
      try { analysis = typeof this.analysisSync === 'function' ? this.analysisSync(sessionId) : undefined } catch { analysis = undefined }
      if (analysis === undefined) {
        try { analysis = await this.getAnalysis(sessionId, Date.now()) } catch { analysis = undefined }
      }
      const goal = this.smartContextAutoGoal(analysis)
      record.goal = goal
      record.source = 'auto'
      record.updatedAt = Date.now()
      record.lastInjection = null
      record.lastAction = { action: 'reset-goal', at: record.updatedAt }
      map.set(sessionId, record)
      this.smartContextInjectionsMap().delete(sessionId)
      this.pruneSmartContextSessions()
      this.saveSmartContextSoon()
      return { ok: true, goal: { text: goal, source: 'auto', updatedAt: record.updatedAt } }
    }
    if (typeof raw !== 'string' || raw.length > 1000) return { ok: false, error: 'smart-context-invalid-goal' }
    const trimmed = raw.trim()
    if (trimmed.length === 0) return this.setSmartContextGoal({ sessionId, goal: null })
    record.goal = trimmed
    record.source = 'user'
    record.updatedAt = Date.now()
    record.lastInjection = null
    record.lastAction = { action: 'set-goal', at: record.updatedAt }
    map.set(sessionId, record)
    this.smartContextInjectionsMap().delete(sessionId)
    this.pruneSmartContextSessions()
    this.saveSmartContextSoon()
    return { ok: true, goal: { text: trimmed, source: 'user', updatedAt: record.updatedAt } }
  }

  smartContextAnchorText(goal) {
    const trimmed = goal.length > 300 ? goal.slice(0, 297) + '…' : goal
    const cyrillic = /[А-Яа-яЁё]/.test(trimmed)
    return cyrillic
      ? `Цель текущей задачи: ${trimmed}\nДержись её и не расширяй объём без просьбы; если данных не хватает — задай до 2 вопросов и остановись.`
      : `Current task goal: ${trimmed}\nStay on this goal and do not expand scope unless asked; if data is missing, ask up to 2 questions and stop.`
  }

  smartContextClaimedGoal(messages) {
    if (!Array.isArray(messages)) return ''
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index]
      if (message === null || typeof message !== 'object' || message.role !== 'user' || message.source?.kind !== 'user') continue
      const content = Array.isArray(message.content)
        ? message.content.filter(block => block?.type === 'text' && typeof block.text === 'string').map(block => block.text).join('')
        : ''
      const text = content.trim()
      if (text.length === 0 || text.startsWith('/')) continue
      if (/^(продолжай|продолжи|дальше|continue|go on|ok|ок)[.!?…]*$/i.test(text)) continue
      return text.slice(0, 1000)
    }
    return ''
  }

  async maybeInjectSmartContext(agent, live, depth, turn, step, messages) {
    if (this.settings.smartContextEnabled !== true || this.settings.smartContextGoalAnchor !== true) return
    if (depth > 0) return
    const sessionId = agent?.id
    if (typeof sessionId !== 'string' || sessionId.length === 0 || typeof agent.inject !== 'function') return
    // Core protection blocks smart context while its reasoning advice is on.
    // With the reasoning switch off the rest (goal anchor) is safe in core mode.
    if (this.isCoreActive(sessionId) && this.settings.smartContextReasoning !== false) return
    const maxInjections = Math.max(0, Number.isSafeInteger(this.settings.smartContextMaxInjectionsPerTurn) ? this.settings.smartContextMaxInjectionsPerTurn : 1)
    if (maxInjections <= 0) return
    let analysis
    try { analysis = this.analysisSync(sessionId) } catch { analysis = undefined }
    if (analysis === undefined) {
      try { analysis = await this.getAnalysis(sessionId, Date.now()) } catch { analysis = undefined }
    }
    const goalRecord = this.smartContextGoalRecord(sessionId, analysis)
    const storedGoal = this.smartContextSessionsMap().get(sessionId)
    const pinnedGoal = storedGoal?.source === 'user' && typeof storedGoal.goal === 'string' ? storedGoal.goal.trim() : ''
    const claimedGoal = this.smartContextClaimedGoal(messages)
    const goal = pinnedGoal.length > 0
      ? pinnedGoal
      : (claimedGoal.length > 0 ? claimedGoal : (typeof goalRecord.goal === 'string' ? goalRecord.goal.trim() : ''))
    if (goal.length === 0) return
    if (this.smartContextClassify(goal).complexity === 'simple') return
    const record = this.smartContextSessionsMap().get(sessionId) ?? {}
    const state = this.smartContextInjectionsMap().get(sessionId)
    const sameTurn = state !== undefined && state.turn === turn && state.goal === goal
    let used = sameTurn ? state.count : 0
    if (!sameTurn && record.lastInjection?.turn === turn && record.lastInjection?.goal === goal) used = Math.max(used, 1)
    const ratio = live !== undefined ? this.contextRatioForSession(live) : null
    const loop = analysis?.loop
    const drift = (typeof loop?.currentStreak === 'number' && loop.currentStreak >= Math.max(1, this.settings.loopRepeatThreshold - 1))
      || (ratio !== null && ratio >= this.settings.contextCompactRatio)
      || (Number.isFinite(step) && step >= 12)
    if (used >= maxInjections) return
    if (used > 0 && !drift) return
    const text = this.smartContextAnchorText(goal)
    const message = {
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text }],
      source: { kind: 'token-forecast-smart-context', form: 'notice', summary: 'Smart context goal anchor' },
    }
    try { agent.inject(message) } catch { return }
    const now = Date.now()
    this.smartContextInjectionsMap().set(sessionId, { turn, step, goal, count: used + 1, pendingMessageId: message.id })
    const nextRecord = {
      ...record,
      lastInjection: { at: now, turn, step, goal, messageId: message.id },
      lastAction: { action: 'inject-goal', at: now, turn, step },
      updatedAt: now,
    }
    this.smartContextSessionsMap().set(sessionId, nextRecord)
    this.pruneSmartContextSessions()
    this.saveSmartContextSoon()
  }

  cleanupSmartContextPending(agent) {
    const sessionId = agent?.id
    if (typeof sessionId !== 'string' || sessionId.length === 0) return
    const state = this.smartContextInjectionsMap().get(sessionId)
    if (state === undefined || typeof state.pendingMessageId !== 'string' || state.pendingMessageId.length === 0) return
    try { agent.inbox?.remove?.(state.pendingMessageId) } catch { /* best-effort */ }
    state.pendingMessageId = null
  }

  clearSmartContextPendingMessages() {
    try {
      const agents = this.dshService('agents')
      const list = typeof agents?.list === 'function' ? agents.list() : []
      for (const agent of list) this.cleanupSmartContextPending(agent)
    } catch { /* optional service */ }
    this.smartContextInjectionsMap().clear()
  }

  /* ----------------------------- dashboard ------------------------------ */

  trackerFor(sessionId, now, analysis) {
    let tracker = this.trackers.get(sessionId)
    if (tracker !== undefined) return tracker
    tracker = {
      sessionId,
      lastHumanSeq: -Infinity,
      notification: null,
      noticeCounter: 0,
      alertCounter: 0,
      requestKey: null,
      increaseAlerts: [],
      lastIncreaseWarnAmount: null,
      exceedAlert: null,
      /** In-chat cards the user closed with ×; scoped to the current request. */
      dismissed: new Set(),
    }
    // Do not replay ancient messages of an already existing chat. Messages
    // admitted after the plugin started (and the very first message of a newly
    // created chat) are new and receive a per-request notice.
    const last = analysis.lastHumanMessage
    if (last !== undefined && typeof last.time === 'number' && last.time < this.startedAt - 1500) {
      tracker.lastHumanSeq = last.seq
    }
    this.trackers.set(sessionId, tracker)
    return tracker
  }

  async getDashboard(request) {
    const sessionId = request?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      throw new RemoteError('gateway/bad-request', 'token-forecast: request needs sessionId', {})
    }
    const now = Date.now()
    let analysis
    try { analysis = await this.getAnalysis(sessionId, now) } catch (error) {
      if (error instanceof RemoteError) throw error
      throw new RemoteError('tokenForecast/failed', `token-forecast: could not read session "${sessionId}": ${String(error)}`, {})
    }
    const tracker = this.trackerFor(sessionId, now, analysis)
    const previousHuman = analysis.humanMessages.findLast(message => message.seq === tracker.lastHumanSeq)
    const newerSession = previousHuman !== undefined && analysis.lastHumanMessage !== undefined
      && (analysis.lastHumanMessage.seq > previousHuman.seq || analysis.lastHumanMessage.time > previousHuman.time)
    const newMessages = analysis.humanMessages.filter(message => message.seq > tracker.lastHumanSeq)
    if (newMessages.length > 0) tracker.lastHumanSeq = newMessages[newMessages.length - 1].seq
    if (newerSession || newMessages.length > 0) {
      this.stopNotices.delete(sessionId)
      this.handoffNotices.delete(sessionId)
      this.pendingChecks.delete(sessionId)
    }

    const [balance, subCtx] = await Promise.all([
      this.getBalanceSnapshot(newerSession || newMessages.length > 0 || this.balance.status === 'idle'),
      this.collectSubagents(sessionId, now),
    ])
    const aggregation = this.aggregateSubagents(analysis, subCtx, now)
    const contextTokensHint = this.contextTokensHint(sessionId, analysis)
    // Every catalogued child already exists in this chat; the model may still
    // spawn more later, but the unconditional fan-out reserve is reduced by
    // the observed children while their real active forecasts are added below.
    const observedSubagentsForMain = subCtx.entries.filter(entry => entry.kind === 'child').length
    const mainForecast = buildForecast({ analysis, contextTokensHint, observedSubagents: observedSubagentsForMain, now })
    const mainTariff = tariffAt(normalizeModelId(mainForecast?.modelId ?? analysis.lastModelId ?? DEFAULT_MODEL_ID), now)
    const forecast = combineForecast(mainForecast, aggregation, analysis, mainTariff, now)
    const pricing = forecast?.tariff ?? mainTariff

    if (newMessages.length > 0) {
      if (this.settings.notifyEachRequest) {
        const message = newMessages[newMessages.length - 1]
        let noticeForecast = forecast !== null && forecast.background !== true ? forecast : null
        if (noticeForecast === null || (noticeForecast.turn !== null && message.turn !== null && noticeForecast.turn !== message.turn)) {
          noticeForecast = buildForecast({
            analysis: { ...analysis, openTurn: null, pendingUsers: [message] },
            contextTokensHint: undefined,
            now,
          })
        }
        if (noticeForecast !== null) {
          const balanceCny = balance.status === 'ready' ? balance.totalCny : null
          tracker.notification = {
            id: `notice-${++tracker.noticeCounter}`,
            time: now,
            userMessageTime: message.time,
            userMessageSeq: message.seq,
            turn: noticeForecast.turn,
            prompt: noticeForecast.prompt,
            forecastCny: noticeForecast.total.costCny,
            tokens: noticeForecast.total.tokens,
            balanceCny,
            percentOfBalance: balanceCny !== null && balanceCny > 0 ? noticeForecast.total.costCny / balanceCny : null,
          }
        }
      } else {
        tracker.notification = null
      }
    }

    if (forecast === null) {
      tracker.increaseAlerts = []
      tracker.lastIncreaseWarnAmount = null
      tracker.exceedAlert = null
    } else {
      const openUser = analysis.openTurn?.userMessages?.[analysis.openTurn.userMessages.length - 1]
      const pendingUser = analysis.pendingUsers[analysis.pendingUsers.length - 1]
      const anchor = openUser?.seq ?? pendingUser?.seq
      const requestKey = anchor !== undefined ? `u:${anchor}` : `t:${forecast.turn ?? 'pending'}`
      if (tracker.requestKey !== requestKey) {
        tracker.requestKey = requestKey
        tracker.increaseAlerts = []
        tracker.lastIncreaseWarnAmount = null
        tracker.exceedAlert = null
        tracker.dismissed.clear()
      }
      const forecastCny = forecast.total.costCny
      if (this.settings.warnIncrease && forecastCny > this.settings.increaseThresholdCny) {
        const previous = tracker.lastIncreaseWarnAmount
        if (previous === null || forecastCny >= previous + ALERT_STEP_CNY) {
          tracker.increaseAlerts.push({
            id: `increase-${++tracker.alertCounter}`,
            turn: forecast.turn,
            time: now,
            forecastCny,
            previousCny: previous,
            thresholdCny: this.settings.increaseThresholdCny,
          })
          tracker.lastIncreaseWarnAmount = forecastCny
          // Keep only the three steps that can be visible at once. Without a
          // hidden backlog, dismissing the visible cards cannot make older
          // warnings pop back into the chat.
          if (tracker.increaseAlerts.length > 3) tracker.increaseAlerts.splice(0, tracker.increaseAlerts.length - 3)
        }
      } else if (!this.settings.warnIncrease) {
        tracker.increaseAlerts = []
        tracker.lastIncreaseWarnAmount = null
      }
      if (!this.settings.warnExceed || balance.status !== 'ready' || typeof balance.totalCny !== 'number') {
        tracker.exceedAlert = null
      } else {
        const reserveCny = this.settings.useReserve ? Math.max(0, this.settings.reserveCny) : 0
        const required = forecastCny + reserveCny
        const remainingAfterForecastCny = balance.totalCny - forecastCny
        if (required > balance.totalCny + 1e-9) {
          if (tracker.exceedAlert === null) tracker.exceedAlert = { id: `exceed-${requestKey}`, firstTime: now }
          tracker.exceedAlert = {
            id: tracker.exceedAlert.id,
            turn: forecast.turn,
            time: tracker.exceedAlert.firstTime,
            forecastCny,
            balanceCny: balance.totalCny,
            reserveCny,
            useReserve: this.settings.useReserve,
            shortfallCny: required - balance.totalCny,
            remainingAfterForecastCny,
            // The forecast itself still fits the balance; only the requested
            // reserve is not covered. The UI uses a calmer title/tone for it.
            reserveOnly: reserveCny > 0 && remainingAfterForecastCny >= 0,
          }
        } else {
          tracker.exceedAlert = null
        }
      }
    }

    const increaseAlerts = this.settings.warnIncrease && forecast !== null
      ? tracker.increaseAlerts
        .filter(alert => alert.forecastCny > this.settings.increaseThresholdCny && !tracker.dismissed.has(alert.id))
        .slice(-3)
      : []
    const exceedAlert = forecast !== null && this.settings.warnExceed && tracker.exceedAlert !== null && !tracker.dismissed.has(tracker.exceedAlert.id)
      ? tracker.exceedAlert
      : null
    const notification = this.settings.notifyEachRequest && tracker.notification !== null && !tracker.dismissed.has(tracker.notification.id)
      ? tracker.notification
      : null
    const tariffClock = buildTariffClock(now, this.holidayCalendar, this.holidayMeta)
    const peakWarningId = tariffClock.windowStartAt === null ? null : `peak-${tariffClock.windowStartAt}`
    const peakAlert = this.settings.warnPeak && tariffClock.band === 'peak' && peakWarningId !== null && !tracker.dismissed.has(peakWarningId)
      ? { id: peakWarningId, time: now, windowStartAt: tariffClock.windowStartAt, untilOffpeakAt: tariffClock.nextChangeAt }
      : null
    const balanceCny = balance.status === 'ready' && typeof balance.totalCny === 'number' ? balance.totalCny : null
    const aggregateSession = cloneUsage(analysis.totals)
    addUsageRecord(aggregateSession, aggregation.childTotal)
    const control = this.buildControlMetrics(sessionId, analysis, subCtx, aggregation, aggregateSession, tariffClock, now)
    this.lastControl.set(sessionId, control)
    const controlAlerts = control.alerts.filter(alert => !tracker.dismissed.has(alert.id))
    let current = null
    if (forecast !== null) {
      const percentOfBalance = balanceCny !== null && balanceCny > 0 ? forecast.total.costCny / balanceCny : null
      const remainingAfterBalanceCny = balanceCny !== null ? balanceCny - forecast.total.costCny : null
      const reserveForAssessment = this.settings.warnExceed && this.settings.useReserve ? Math.max(0, this.settings.reserveCny) : 0
      let risk = 'ok'
      if (balanceCny === null) risk = forecast.total.costCny > this.settings.increaseThresholdCny ? 'increase' : 'unknown'
      else if (forecast.total.costCny > balanceCny) risk = 'exceed'
      else if (forecast.total.costCny + reserveForAssessment > balanceCny) risk = 'reserve'
      else if (forecast.total.costCny > this.settings.increaseThresholdCny) risk = 'increase'
      current = { ...forecast, percentOfBalance, remainingAfterBalanceCny, risk }
    }

    // Stage 4: expose a live, provider-usage-grounded benchmark snapshot.
    // This is a measurement of the current session, not a causal A/B claim.
    const measuredUsageRows = usageRecordsFromTurns(analysis.turns)
    const benchmarkTelemetry = {
      scope: 'current-session',
      evidence: measuredUsageRows.length > 0 ? 'provider-usage' : 'no-provider-usage',
      measured: summarizeUsage(measuredUsageRows),
      cache: cacheMetrics(measuredUsageRows),
      comparisonAvailable: false,
      comparisonReason: 'A matched baseline cohort has not been recorded.',
    }

    const chronologyEntries = (this.chronology.get(sessionId) ?? []).slice().reverse()
    const smartContext = await this.buildSmartContextView(sessionId, analysis, undefined)
    // The session has been read successfully above. Cache a conservative live
    // runtime probe for this plugin process; it never touches user/session data.
    if (this.runtimeValidationPromise === null) {
      this.runtimeValidationPromise = runLiveDshValidation(this.ctx, {
        dataDir: this.dataDir,
        sessionReadVerified: true,
      }).catch(error => ({
        checkedAt: Date.now(), mode: 'live-readonly-probe', liveDshVerified: false,
        evidence: { requiredCapabilities: false, sessionReadVerified: true, storageRoundTrip: false },
        storageError: error instanceof Error ? error.message : String(error),
        note: 'Runtime validation probe failed; no production savings claim is authorized.',
      }))
    }
    const runtimeValidation = await this.runtimeValidationPromise
    const integration = buildIntegrationDiagnostics(this.ctx, {
      benchmarkSampleCount: this.benchmarkSamples.length,
      benchmarkStorageLoaded: this.benchmarkStorageLoaded,
      sessionUsageCount: measuredUsageRows.length,
      subagentDiscovery: subCtx.supported ? (subCtx.errors.length ? 'error' : 'available') : 'unavailable',
      runtimeValidation,
    })
    const benchmarkComparison = compareBenchmarkSamples(this.benchmarkSamples)
    const readiness = buildProductionReadiness({ integration, benchmark: benchmarkComparison })
    return {
      generatedAt: now,
      sessionId,
      settings: publicSettings(this.settings),
      balance: { ...balance },
      pricing,
      session: aggregateSession,
      current,
      historyCount: analysis.turns.filter(turn => turn.userMessages.length > 0 || turn.calls > 0).length,
      subagents: {
        ...aggregation.summary,
        currentCostCny: forecast?.subagents?.attributedCurrentActualCny ?? 0,
        activeForecastCny: forecast?.subagents?.activeForecastCny ?? 0,
        activeActualCny: forecast?.subagents?.activeActualCny ?? 0,
        backgroundIncludedCny: forecast?.subagents?.backgroundIncludedCny ?? 0,
      },
      increaseAlerts,
      exceedAlert,
      notification,
      tariffClock,
      peakAlert,
      control,
      controlAlerts,
      benchmark: { ...benchmarkTelemetry, samples: this.benchmarkSamples.slice(-100), comparison: benchmarkComparison },
      integration,
      readiness,
      chronology: { enabled: this.settings.agentChronology, entries: chronologyEntries },
      smartContext,
      storage: { dataDir: this.dataDir },
    }
  }

  /**
   * Paginated, newest-first request feed. Only the requested page crosses the
   * wire; the browser never receives hundreds of history records at once.
   */
  async getHistory(request) {
    const sessionId = request?.sessionId
    const offset = Number(request?.offset)
    const limit = Number(request?.limit)
    if (typeof sessionId !== 'string' || sessionId.length === 0
      || !Number.isSafeInteger(offset) || offset < 0
      || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
      throw new RemoteError('gateway/bad-request', 'token-forecast: getHistory needs sessionId, offset >= 0 and 1 <= limit <= 100', {})
    }
    const now = Date.now()
    let analysis
    try { analysis = await this.getAnalysis(sessionId, now) } catch (error) {
      if (error instanceof RemoteError) throw error
      throw new RemoteError('tokenForecast/failed', `token-forecast: could not read session "${sessionId}": ${String(error)}`, {})
    }
    const subCtx = await this.collectSubagents(sessionId, now)
    const aggregation = this.aggregateSubagents(analysis, subCtx, now)
    const rows = requestHistory(analysis).map(item => {
      const childUsage = aggregation.attributed.get(item.turn)
      if (childUsage === undefined) {
        return { ...item, mainCostCny: item.costCny, mainTokens: item.tokens, mainCalls: item.calls, subagentCostCny: 0, subagentTokens: 0, subagentCalls: 0, subagentCount: 0 }
      }
      return {
        ...item,
        mainCostCny: item.costCny,
        mainTokens: item.tokens,
        mainCalls: item.calls,
        costCny: item.costCny + childUsage.costCny,
        tokens: item.tokens + childUsage.totalTokens,
        calls: item.calls + childUsage.calls,
        subagentCostCny: childUsage.costCny,
        subagentTokens: childUsage.totalTokens,
        subagentCalls: childUsage.calls,
        subagentCount: aggregation.childrenByTurn.get(item.turn)?.size ?? 0,
      }
    })
    // Pin a lazy feed to the newest Turn it started with. Later pages then
    // keep their original offsets even when a new main request is appended.
    const requestedAnchor = Number.isSafeInteger(request?.anchorTurn) ? request.anchorTurn : null
    const anchorTurn = requestedAnchor ?? (rows.length > 0 ? rows[0].turn : null)
    const snapshotRows = anchorTurn === null ? rows : rows.filter(row => row.turn <= anchorTurn)
    const items = snapshotRows.slice(offset, offset + limit)
    return { items, total: snapshotRows.length, offset, limit, hasMore: offset + items.length < snapshotRows.length, anchorTurn }
  }

  /* ------------------------------ benchmark ------------------------------ */

  async recordBenchmarkSample(request) {
    const sessionId = typeof request?.sessionId === 'string' ? request.sessionId.trim() : ''
    const taskKey = typeof request?.taskKey === 'string' ? request.taskKey.trim() : ''
    const variant = request?.variant
    const lockKey = sessionId && taskKey && ['baseline', 'optimized'].includes(variant)
      ? JSON.stringify([sessionId, taskKey, variant]) : null
    if (lockKey === null) return this.recordBenchmarkSampleOnce(request)
    this.benchmarkInFlight ??= new Map()
    const pending = this.benchmarkInFlight.get(lockKey)
    if (pending) return pending
    const task = this.recordBenchmarkSampleOnce(request)
    this.benchmarkInFlight.set(lockKey, task)
    try { return await task } finally {
      if (this.benchmarkInFlight.get(lockKey) === task) this.benchmarkInFlight.delete(lockKey)
    }
  }

  async recordBenchmarkSampleOnce(request) {
    const sessionId = request?.sessionId
    const taskKey = typeof request?.taskKey === 'string' ? request.taskKey.trim() : ''
    const variant = request?.variant
    if (typeof sessionId !== 'string' || !sessionId || !taskKey || taskKey.length > 160 || !['baseline', 'optimized'].includes(variant)) {
      throw new RemoteError('gateway/bad-request', 'token-forecast: invalid benchmark sample request', {})
    }
    // Saving is idempotent for a session/task/cohort tuple. This prevents a
    // repeated click or remote retry from weighting one run more than once.
    const existing = this.benchmarkSamples.find(row => row.sessionId === sessionId && row.taskKey === taskKey && row.variant === variant)
    if (existing) return { ok: true, duplicate: true, sample: existing, comparison: compareBenchmarkSamples(this.benchmarkSamples), sampleCount: this.benchmarkSamples.length }
    let analysis
    try { analysis = await this.getAnalysis(sessionId, Date.now()) } catch (error) {
      throw new RemoteError('tokenForecast/benchmark-read-failed', `token-forecast: could not read session for benchmark: ${String(error)}`, {})
    }
    const records = usageRecordsFromTurns(analysis.turns)
    if (records.length === 0) throw new RemoteError('tokenForecast/benchmark-no-usage', 'token-forecast: this session has no provider usage records to measure', {})
    const turns = analysis.turns.filter(turn => Number.isFinite(turn.startTime) || Number.isFinite(turn.endTime))
    const times = turns.flatMap(turn => [turn.startTime, turn.endTime]).filter(Number.isFinite)
    const subCtx = await this.collectSubagents(sessionId, Date.now())
    const aggregation = this.aggregateSubagents(analysis, subCtx, Date.now())
    const hasUnsupportedChild = subCtx.errors.length > 0 || subCtx.entries.some(entry => entry.kind === 'child'
      && (entry.mode === 'external' || entry.mode === 'unknown' || !subCtx.localEntries.some(local => local.id === entry.id)))
    const childCostCoverageComplete = subCtx.localEntries.every(entry => {
      const child = subCtx.analyses.get(entry.id)
      const childRows = usageRecordsFromTurns(child?.turns ?? [])
      return childRows.length > 0 && childRows.every(row => row.costCny !== null)
    })
    const subagentCostCny = subCtx.supported && !hasUnsupportedChild
      && subCtx.entries.filter(entry => entry?.kind === 'child').every(entry => subCtx.localEntries.some(local => local.id === entry.id)
        && (entry.mode === undefined || entry.mode === 'local'))
      && subCtx.localEntries.every(entry => subCtx.analyses.get(entry.id)?.totals !== undefined)
      && childCostCoverageComplete ? aggregation.childTotal.costCny : null
    const sample = createBenchmarkSample({
      sessionId, taskKey, variant, records,
      metrics: {
        toolCalls: analysis.turns.reduce((sum, turn) => sum + (Number.isFinite(turn.calls) ? turn.calls : 0), 0),
        subagentCostCny,
        // DSH exposes no verified per-sample compaction-cost field here; keep it unknown.
        compactionCostCny: null,
        qualityScore: Number.isFinite(request?.qualityScore) ? request.qualityScore : null,
        qualityScale: Number.isFinite(request?.qualityScore) ? 5 : null,
        durationMs: times.length > 1 ? Math.max(...times) - Math.min(...times) : null,
      },
    })
    // Keep a bounded history; writes are serialized and atomic like other plugin state.
    const previousSamples = this.benchmarkSamples
    this.benchmarkSamples = [...previousSamples, sample].slice(-500)
    try { await this.persist(this.benchmarkFile, { version: 1, samples: this.benchmarkSamples }); this.benchmarkStorageLoaded = true } catch (error) {
      this.benchmarkSamples = previousSamples
      throw new RemoteError('tokenForecast/benchmark-save-failed', `token-forecast: could not persist benchmark sample: ${String(error)}`, {})
    }
    const comparison = compareBenchmarkSamples(this.benchmarkSamples)
    // A user-entered score is explicit human feedback, not an automated evaluator.
    // Only matched task pairs with verified same-model identity can trigger rollback.
    const qualityPair = comparison.pairs.find(pair => pair.taskKey === taskKey)
    let qualityFeedback = null
    if (variant === 'optimized' && qualityPair?.sameModels === true
      && Number.isFinite(qualityPair.baseline?.qualityScore)
      && Number.isFinite(qualityPair.optimized?.qualityScore)) {
      qualityFeedback = qualityFeedbackFromBenchmarkPair(qualityPair, { allowedDrop: 0.5 })
      if (qualityFeedback.regression) this.recordAdaptiveFailure(sessionId, 'quality-regression')
    }
    return { ok: true, sample, comparison, qualityFeedback, sampleCount: this.benchmarkSamples.length }
  }

  async clearBenchmarkSamples() {
    const previous = this.benchmarkSamples
    this.benchmarkSamples = []
    try { await this.persist(this.benchmarkFile, { version: 1, samples: [] }); this.benchmarkStorageLoaded = true } catch (error) {
      this.benchmarkSamples = previous
      throw new RemoteError('tokenForecast/benchmark-save-failed', `token-forecast: could not clear benchmark samples: ${String(error)}`, {})
    }
    return { ok: true, sampleCount: 0, comparison: compareBenchmarkSamples([]) }
  }

  /* ----------------------------- settings ------------------------------- */

  async saveSettings(request) {
    return this.saveSettingsInternal(request)
  }

  async saveSettingsInternal(request, options = {}) {
    const previous = this.settings
    const provided = request?.settings !== null && typeof request?.settings === 'object' ? request.settings : null
    const changedKeys = provided === null ? [] : Object.keys(provided)
      .filter(key => provided[key] !== previous[key])
    const modeKeysChanged = changedKeys.filter(key => ['smartMode', 'smartModeProfile', 'dynamicProfile'].includes(key))
    const callerAuto = provided !== null && provided.smartModeProfile === 'auto'
      && modeKeysChanged.length === 1
    let candidate
    try {
      candidate = mergeSettingsPatch(previous, request?.settings)
    } catch (error) {
      throw new RemoteError('gateway/bad-request', `token-forecast: invalid settings: ${String(error?.message ?? error)}`, {})
    }
    if (candidate.smartModeProfile === 'manual' && candidate.adaptiveControllerEnabled === true) {
      // Manual owns the policy without an automatic controller overwriting it.
      candidate = { ...candidate, adaptiveControllerEnabled: false }
    }
    const enteredAuto = callerAuto
    if (enteredAuto && candidate.smartMode === true && candidate.smartModeProfile === 'auto') {
      // Switching from another mode/policy to automatic (or turning dynamic on)
      // refreshes thresholds from current spend history; UI edits that only
      // change other fields keep the stored numbers.
      let scan
      try {
        const sessionsDir = this.sessionsDirectory()
        if (this.usageIndex.sessionsDir !== sessionsDir) this.usageIndex = new UsageIndex(sessionsDir)
        await this.usageIndex.scan({ sessionsDir })
        scan = this.aggregateSpendRecords(this.usageIndex.sessionsSync(), Date.now(), { includeSignals: true })
      } catch { scan = null }
      if (scan === null) {
        try { scan = this.scanSpendSessions(this.sessionsDirectory(), { includeSignals: true }) } catch { scan = null }
      }
      if (scan !== null && scan.sessions > 0) {
        options.smartThresholds = this.normalizeSmartThresholds(this.computeSmartThresholds(scan.samples))
        if (scan.signals !== undefined) options.smartAutoModes = deriveSmartAutoModes(scan.signals).modes
      }
    }
    const smartEnabledNow = candidate.smartMode === true
    const smartTransition = candidate.smartMode !== previous.smartMode
      || (smartEnabledNow && candidate.smartModeProfile !== previous.smartModeProfile)
    // Manual never overwrites numbers. SecContext is only an on/off feature;
    // it neither owns nor applies numeric policies.
    const smartAutoApply = smartEnabledNow && candidate.smartModeProfile !== 'manual'
      && smartTransition
    const previousOverrides = this.smartManualOverrides ?? []
    const manualOverrides = trackSmartManualOverrides(previousOverrides, {
      smartWasOn: previous.smartMode === true,
      smartIsOn: smartEnabledNow,
      internal: options.internal === true,
      changedFields: changedKeys,
      subagentsEnabled: candidate.subagentsEnabled,
    })

    let smartThresholds = options.smartThresholds ?? null
    let smartAutoModes = options.smartAutoModes ?? null
    if (smartAutoApply && candidate.smartModeProfile === 'auto' && (smartThresholds === null || smartAutoModes === null)) {
      try {
        const scan = this.scanSpendSessions(this.sessionsDirectory(), { includeSignals: true })
        if (smartThresholds === null) smartThresholds = this.computeSmartThresholds(scan.samples)
        if (smartAutoModes === null && scan.signals !== undefined) smartAutoModes = deriveSmartAutoModes(scan.signals).modes
      } catch {
        if (smartThresholds === null) smartThresholds = this.computeSmartThresholds({})
      }
    }
    let next = candidate
    if (smartAutoApply) {
      try {
        next = normalizeSettings(applyPolicyPresets(candidate, {
          applySmart: smartAutoApply,
          smartPolicy: candidate.smartModeProfile,
          smartThresholds,
          smartAutoModes,
          manualOverrides,
        }), false)
        if (candidate.smartMode === true && candidate.smartModeProfile !== 'manual'
          && !manualOverrides.includes('subagentPeakPolicy')) {
          // Any automatic SmartECO policy forbids subagents at peak prices.
          next = { ...next, subagentPeakPolicy: 'deny' }
        }
      } catch (error) {
        throw new RemoteError('gateway/bad-request', `token-forecast: invalid policy preset: ${String(error?.message ?? error)}`, {})
      }
    }
    this.settings = next
    try {
      await this.persistSettings()
    } catch (error) {
      this.settings = previous
      throw new RemoteError('tokenForecast/save-failed', `token-forecast: could not save settings: ${String(error)}`, {})
    }
    const overridesChanged = previousOverrides.length !== manualOverrides.length
      || previousOverrides.some((key, index) => key !== manualOverrides[index])
    this.smartManualOverrides = manualOverrides
    if (overridesChanged) {
      try { await this.persistSmartManualOverrides() } catch { /* guards stay active in memory */ }
    }
    const increaseControlsChanged = previous.warnIncrease !== next.warnIncrease
      || previous.increaseThresholdCny !== next.increaseThresholdCny
    const exceedControlsChanged = previous.warnExceed !== next.warnExceed
      || previous.useReserve !== next.useReserve
      || previous.reserveCny !== next.reserveCny
    const peakWarningChanged = previous.warnPeak !== next.warnPeak
    const controlControlsChanged = [
      'budgetMode', 'turnWarnCny', 'turnStopCny', 'sessionWarnCny', 'sessionStopCny', 'tokenLimitsEnabled',
      'turnStopTokens', 'sessionStopTokens', 'contextWarnRatio', 'contextCompactRatio', 'compactMode', 'notifyContextPressure',
      'toolOutputWarnChars', 'toolOutputMaxChars', 'toolOutputMaxLines', 'toolOutputMode', 'readRequireRange',
      'loopRepeatThreshold', 'loopPolicy', 'subagentMaxCalls', 'subagentWarnCny', 'subagentStopCny',
      'subagentPeakPolicy', 'subagentsEnabled', 'smartMode', 'smartModeProfile', 'smartContextEnabled', 'smartContextProfile', 'toolOutputMaxTokens', 'coreMode', 'handoffHeavyRun', 'handoffChecks',
      'heavyCommandPatterns', 'checksCommandPatterns', 'handoffLauncher',
    ].some(key => previous[key] !== next[key])
    for (const tracker of this.trackers.values()) {
      if (increaseControlsChanged) {
        tracker.increaseAlerts = []
        tracker.lastIncreaseWarnAmount = null
        for (const id of [...tracker.dismissed]) {
          if (id.startsWith('increase-')) tracker.dismissed.delete(id)
        }
      }
      if (exceedControlsChanged) {
        tracker.exceedAlert = null
        for (const id of [...tracker.dismissed]) {
          if (id.startsWith('exceed-')) tracker.dismissed.delete(id)
        }
      }
      if (peakWarningChanged) {
        for (const id of [...tracker.dismissed]) {
          if (id.startsWith('peak-')) tracker.dismissed.delete(id)
        }
      }
      if (controlControlsChanged) {
        for (const id of [...tracker.dismissed]) {
          if (/^(budget-|context-|loop-|subagent-|output-)/.test(id)) tracker.dismissed.delete(id)
        }
      }
      if (!next.notifyEachRequest) {
        tracker.notification = null
        for (const id of [...tracker.dismissed]) {
          if (id.startsWith('notice-')) tracker.dismissed.delete(id)
        }
      }
    }
    if (controlControlsChanged) {
      this.stopNotices.clear()
      this.pendingChecks.clear()
      this.lastControl.clear()
      if (next.handoffHeavyRun !== true && next.handoffChecks !== true) this.handoffNotices.clear()
    }
    if (previous.compactMode !== next.compactMode || previous.contextCompactRatio !== next.contextCompactRatio) {
      this.autoCompactState.clear()
    }
    this.syncChronologyFeature()
    this.syncHandoffPrompt()
    if (previous.smartContextEnabled !== next.smartContextEnabled && next.smartContextEnabled !== true) {
      this.clearSmartContextPendingMessages()
    }
    if (previous.smartMode === true && next.smartMode !== true) this.adaptiveSafetyLocks.clear()
    const previousSmartActive = previous.smartMode === true && previous.smartModeProfile === 'auto'
    const nextSmartActive = next.smartMode === true && next.smartModeProfile === 'auto'
    const dynamicNowEligible = nextSmartActive && next.dynamicProfile === true
    const dynamicWasEligible = previousSmartActive && previous.dynamicProfile === true
    if (dynamicNowEligible && !dynamicWasEligible) {
      // Turning on dynamic thresholds (or entering automatic mode from any
      // other policy/mode) refreshes immediately from spend history.
      this.scheduleDynamicRecalc(0)
    } else if (!dynamicNowEligible && this.dynamicRecalcTimer !== null) {
      clearTimeout(this.dynamicRecalcTimer)
      this.dynamicRecalcTimer = null
    }
    return { settings: publicSettings(this.settings) }
  }

  async refreshBalance() {
    await this.getBalanceSnapshot(true)
    return { ...this.balance }
  }

  /**
   * User-forced fallback range. The default picks the answered history through
   * the newest answered, tool-pairing balanced node (including unread tool
   * results). With includeUnanswered it picks the widest balanced span instead
   * — including a compaction checkpoint and trailing user input — so a manual
   * click still attempts compaction when no answered range exists. In both
   * cases the protected initial system message and unfinished tool calls stay
   * outside the range.
   */
  selectForcedCompactionRange(agent, includeUnanswered = false) {
    const session = agent?.session
    const nodes = session?.surface?.nodes
    if (!Array.isArray(nodes) || nodes.length === 0 || typeof session.eventAt !== 'function') return null
    const events = []
    for (const seq of nodes) {
      const event = session.eventAt(seq)
      if (event === undefined || event === null) return null
      events.push(event)
    }
    let startIndex = events[0]?.type === 'system/message' ? 1 : 0
    const cutBalanced = [true]
    let openCalls = 0
    for (const event of events) {
      let delta = 0
      if (event.type === 'assistant/message') {
        const blocks = event.data?.message?.content
        if (Array.isArray(blocks)) delta = blocks.filter(block => block?.type === 'tool-call').length
      } else if (event.type === 'tool/result') {
        delta = -1
      }
      openCalls += delta
      if (openCalls < 0) return null
      cutBalanced.push(openCalls === 0)
    }
    while (startIndex < events.length && cutBalanced[startIndex] !== true) startIndex += 1
    if (startIndex >= events.length) return null
    if (includeUnanswered === true) {
      let endIndex = -1
      for (let index = events.length - 1; index >= startIndex; index -= 1) {
        if (cutBalanced[index + 1] === true) {
          endIndex = index
          break
        }
      }
      if (endIndex < startIndex) return null
      return { start: nodes[startIndex], end: nodes[endIndex] }
    }
    let endIndex = -1
    for (let index = events.length - 1; index >= startIndex; index -= 1) {
      const event = events[index]
      const answeredAssistant = event.type === 'assistant/message'
        && (typeof session.deriveEventMessage !== 'function' || session.deriveEventMessage(event) !== null)
      if ((answeredAssistant || event.type === 'tool/result') && cutBalanced[index + 1] === true) {
        endIndex = index
        break
      }
    }
    if (endIndex < startIndex) return null
    return { start: nodes[startIndex], end: nodes[endIndex] }
  }

  /** Whether DSH refused a manual summary because it was not smaller than the chosen span. */
  isCompactionShrinkFailure(error) {
    if (error?.code !== 'summary' && error?.name !== 'ManualCompactionError') return false
    const text = `${String(error?.message ?? '')} ${String(error?.cause?.message ?? '')}`
    return /not smaller|smaller summary/i.test(text)
  }

  /** Whether the agent still has active work (DSH manual compaction requires idle). */
  isCompactionBusyFailure(error) {
    if (error?.code === 'busy') return true
    const text = `${String(error?.message ?? '')} ${String(error?.cause?.message ?? '')}`
    return /already has active work|not idle|active compaction|maintenance/i.test(text)
  }

  /** Write a compact diagnostic entry without risking the compaction itself. */
  recordCompactionDebug(agent, extra = {}) {
    try {
      const file = join(this.dataDir, 'compact-debug.json')
      const previous = readJsonSync(file, null)
      const attempts = Array.isArray(previous?.attempts) ? previous.attempts.slice(-19) : []
      const session = agent?.session
      const nodes = session?.surface?.nodes
      const first = Array.isArray(nodes) && nodes.length > 0 && typeof session.eventAt === 'function'
        ? session.eventAt(nodes[0])?.type ?? null : null
      const last = Array.isArray(nodes) && nodes.length > 0 && typeof session.eventAt === 'function'
        ? session.eventAt(nodes[nodes.length - 1])?.type ?? null : null
      attempts.push({
        at: Date.now(),
        sessionId: typeof agent?.id === 'string' ? agent.id : null,
        surfaceNodes: Array.isArray(nodes) ? nodes.length : null,
        firstType: first,
        lastType: last,
        answeredRange: this.selectForcedCompactionRange(agent),
        widestRange: this.selectForcedCompactionRange(agent, true),
        ...extra,
      })
      writeFileSync(file, JSON.stringify({ updatedAt: Date.now(), attempts }, null, 2))
    } catch { /* diagnostics must never break compaction */ }
  }

  /**
   * Force a manual idle compaction through DSH's own compaction engine when its
   * conservative compactNow() selector finds no answered range. Prefer the
   * answered span; if it is absent or too small for DSH to shrink, retry with
   * every balanced non-system node, including a checkpoint and pending input.
   * No summarizer is implemented here; the engine performs the summary and
   * checkpoint.
   */
  async forceManualCompaction(agent, compaction, signal) {
    if (typeof agent?.runMaintenance !== 'function') return null
    if (typeof compaction?.compactRange !== 'function' || typeof compaction?.routedBudgets !== 'function') return null
    return await agent.runMaintenance(async (agentSignal) => {
      const operationSignal = AbortSignal.any([agentSignal, signal])
      const answeredRange = this.selectForcedCompactionRange(agent)
      const widestRange = this.selectForcedCompactionRange(agent, true)
      const ranges = []
      if (answeredRange !== null) ranges.push(answeredRange)
      if (widestRange !== null && (answeredRange === null
        || widestRange.start !== answeredRange.start || widestRange.end !== answeredRange.end)) {
        ranges.push(widestRange)
      }
      if (ranges.length === 0) return null
      const budgets = compaction.routedBudgets(agent.session)
      if (budgets === null || budgets === undefined || typeof budgets !== 'object') return null
      const options = {
        ...budgets,
        owner: null,
        stability: 'selected-span',
        flush: async () => {
          const sessions = this.dshService('sessions')
          if (sessions !== undefined && typeof sessions.flush === 'function') await sessions.flush(agent.session)
        },
      }
      for (let index = 0; index < ranges.length; index += 1) {
        const range = ranges[index]
        try {
          return await compaction.compactRange(range.start, range.end, agent, options, operationSignal)
        } catch (error) {
          if (index + 1 >= ranges.length || !this.isCompactionShrinkFailure(error)) throw error
        }
      }
      return null
    })
  }

  /**
   * Run one manual compaction attempt through the built-in compaction service.
   * The service is the same one behind `/compact`; the plugin never implements
   * its own summarizer. Returns { busy: true } when DSH rejects the attempt
   * because the agent still has active work.
   */
  async compactAgentNow(agent) {
    const compaction = this.getCompactionService(agent)
    if (compaction === undefined || typeof compaction.compactNow !== 'function') {
      return { ok: false, compacted: false, error: 'compaction-unavailable' }
    }
    let result
    try {
      result = await compaction.compactNow(agent, AbortSignal.timeout(180000))
    } catch (error) {
      if (this.isCompactionBusyFailure(error)) return { busy: true }
      if (!this.isCompactionShrinkFailure(error)) {
        return { ok: false, compacted: false, error: String(error?.message ?? error) }
      }
    }
    let forced = false
    if (result === null || result === undefined) {
      try {
        result = await this.forceManualCompaction(agent, compaction, AbortSignal.timeout(180000))
        forced = result !== null && result !== undefined
      } catch (error) {
        if (this.isCompactionBusyFailure(error)) return { busy: true }
        return { ok: false, compacted: false, error: String(error?.message ?? error) }
      }
    }
    return {
      ok: true,
      compacted: result !== null && result !== undefined,
      ...(forced ? { forced: true } : {}),
      ...(result ? { shadowedTokenCount: typeof result.shadowedTokenCount === 'number' ? result.shadowedTokenCount : null } : {}),
    }
  }

  /**
   * Collect live subagent work before a handoff. A local descendant is active
   * when its Agent is running or its log still has an open Turn. External or
   * unknown children cannot be interrupted through DSH's local service; they
   * are reported explicitly and the handoff refuses to stop anything.
   */
  async collectActiveHandoffChildren(sessionId, now) {
    const subCtx = await this.collectSubagents(sessionId, now)
    const agents = this.dshService('agents')
    const active = []
    for (const entry of subCtx.entries) {
      if (entry?.kind !== 'child') continue
      const childAnalysis = subCtx.analyses.get(entry.id)
      const childAgent = agents !== undefined && typeof agents.get === 'function' ? agents.get(entry.id) : undefined
      const external = entry.mode === 'external' || entry.mode === 'unknown'
      const openTurn = childAnalysis?.openTurn ?? null
      const running = childAgent?.status === 'running'
        || (openTurn !== null && openTurn !== undefined)
        || (external && entry.activity === 'running')
      if (!running) continue
      const turns = Array.isArray(childAnalysis?.turns) ? childAnalysis.turns : []
      const lastTurn = turns.length > 0 ? turns[turns.length - 1] : null
      const task = openTurn?.promptText ?? lastTurn?.promptText ?? childAnalysis?.lastHumanMessage?.prompt ?? ''
      active.push({
        id: entry.id,
        name: entry.name ?? entry.label ?? entry.id,
        path: entry.path ?? entry.name ?? entry.label ?? entry.id,
        task: typeof task === 'string' ? task : '',
        status: typeof childAgent?.status === 'string' ? childAgent.status : (entry.activity ?? 'unknown'),
        mode: entry.mode ?? 'local',
        uninterruptible: external,
      })
    }
    return { active, errors: subCtx.errors, supported: subCtx.supported }
  }

  isHandoffAgentRunning(sessionId) {
    try {
      const agents = this.dshService('agents')
      const agent = agents !== undefined && typeof agents.get === 'function' ? agents.get(sessionId) : undefined
      return agent !== undefined && agent !== null && agent.status === 'running'
    } catch {
      return false
    }
  }

  handoffWorkingDir(sessionId) {
    try {
      const live = this.ctx.sessions.get(sessionId)
      const workingDirectory = this.dshService('workingDirectory')
      if (live !== undefined && workingDirectory !== undefined && typeof workingDirectory.get === 'function') {
        const directory = workingDirectory.get(live)
        if (typeof directory === 'string' && directory.length > 0) return directory
      }
      if (typeof live?.header?.cwd === 'string' && live.header.cwd.length > 0) return live.header.cwd
    } catch { /* fall back to the Host working directory */ }
    return process.cwd()
  }

  /** Build the exact memory, paths, prompt and task list that a handoff will carry. */
  async buildHandoffPreviewFor(sessionId) {
    const loaded = await this.sessionEvents(sessionId)
    const active = await this.collectActiveHandoffChildren(sessionId, Date.now())
    const rootRunning = this.isHandoffAgentRunning(sessionId)
    const preview = buildHandoffPreview({
      sessionId,
      events: loaded.events,
      cwd: this.handoffWorkingDir(sessionId),
      rootRunning,
      activeChildren: active.active,
    })
    preview.rootRunning = rootRunning
    preview.subagentErrors = active.errors.slice(0, 10)
    preview.externalActive = active.active.some(child => child.uninterruptible === true)
    return preview
  }

  async previewHandoff(request) {
    const sessionId = request?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      throw new RemoteError('gateway/bad-request', 'token-forecast: previewHandoff needs sessionId', {})
    }
    try {
      return await this.buildHandoffPreviewFor(sessionId)
    } catch (error) {
      if (error instanceof RemoteError) throw error
      throw new RemoteError('tokenForecast/handoff-preview-failed', `token-forecast: could not build the handoff preview: ${String(error?.message ?? error)}`, {})
    }
  }

  /**
   * Wait until the root and every active child have stopped. Cancellation and
   * child interruption are retried while waiting because a child finishing
   * can wake its parent once more.
   */
  async waitForHandoffStop(sessionId, childIds, timeoutMs = 12000) {
    const subagents = this.dshService('subagents')
    const controller = this.dshService('sessionController')
    const lastAction = new Map()
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const rootRunning = this.isHandoffAgentRunning(sessionId)
      if (rootRunning && controller !== undefined && typeof controller.cancel === 'function') {
        const last = lastAction.get('root') ?? 0
        if (Date.now() - last >= 500) {
          lastAction.set('root', Date.now())
          try { controller.cancel({ sessionId }) } catch { /* retried below */ }
        }
      }
      const runningChildren = childIds.filter(id => this.isHandoffAgentRunning(id))
      for (const childId of runningChildren) {
        const last = lastAction.get(childId) ?? 0
        if (Date.now() - last < 500) continue
        lastAction.set(childId, Date.now())
        try {
          if (subagents !== undefined && typeof subagents.interrupt === 'function') {
            subagents.interrupt(childId, { kind: 'user' })
          } else if (subagents !== undefined && typeof subagents.interruptByUser === 'function') {
            subagents.interruptByUser(childId)
          }
        } catch { /* retried below */ }
      }
      if (!this.isHandoffAgentRunning(sessionId) && childIds.every(id => !this.isHandoffAgentRunning(id))) {
        return { ok: true }
      }
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    const remainingChildren = childIds.filter(id => this.isHandoffAgentRunning(id))
    const rootStillRunning = this.isHandoffAgentRunning(sessionId)
    return {
      ok: false,
      detail: `root=${rootStillRunning ? 'running' : 'idle'}, children=${remainingChildren.join(',') || 'none'}`,
    }
  }

  /**
   * Explicit user-confirmed handoff: verify that every active task is in the
   * memory, stop the active subagents and current turn, then create a new chat
   * in the same workspace and send the assembled memory as its first prompt.
   * No summarization request is made here; the summary is DSH's own last
   * compaction summary or the last assistant answer when no summary exists.
   */
  async handoffToNewChat(request) {
    const sessionId = request?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      throw new RemoteError('gateway/bad-request', 'token-forecast: handoffToNewChat needs sessionId', {})
    }
    if (this.handoffInFlight.has(sessionId)) {
      return { ok: false, error: 'handoff-busy' }
    }
    this.handoffInFlight.add(sessionId)
    try {
      const controller = this.dshService('sessionController')
      const subagents = this.dshService('subagents')
      if (controller === undefined || typeof controller.create !== 'function' || typeof controller.prompt !== 'function') {
        return { ok: false, error: 'handoff-create-unavailable' }
      }
      let preview = null
      let activeChildren = []
      // Rebuild twice when a child appeared while the preview was being read.
      // Stop nothing until every active child is explicitly present in memory.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const loaded = await this.sessionEvents(sessionId)
        const active = await this.collectActiveHandoffChildren(sessionId, Date.now())
        const rootRunning = this.isHandoffAgentRunning(sessionId)
        preview = buildHandoffPreview({
          sessionId,
          events: loaded.events,
          cwd: this.handoffWorkingDir(sessionId),
          rootRunning,
          activeChildren: active.active,
        })
        activeChildren = active.active
        if (includesActiveChildren(preview.unfinished, activeChildren)) break
        preview = null
      }
      if (preview === null) {
        return { ok: false, error: 'handoff-summary-incomplete' }
      }
      if (preview.promptSource !== 'last-user-message') {
        return { ok: false, error: 'handoff-no-prompt' }
      }
      if (preview.uninterruptibleCount > 0) {
        return { ok: false, error: 'handoff-external-active', detail: String(preview.uninterruptibleCount) }
      }

      const childIds = activeChildren.map(child => child.id)
      const runningChildren = childIds.filter(id => this.isHandoffAgentRunning(id))
      if (runningChildren.length > 0) {
        if (subagents === undefined || (typeof subagents.interrupt !== 'function' && typeof subagents.interruptByUser !== 'function')) {
          return { ok: false, error: 'handoff-stop-failed', detail: 'interrupt-unavailable' }
        }
        for (const childId of runningChildren) {
          try {
            if (typeof subagents.interrupt === 'function') subagents.interrupt(childId, { kind: 'user' })
            else subagents.interruptByUser(childId)
          } catch (error) {
            return { ok: false, error: 'handoff-stop-failed', detail: String(error?.message ?? error) }
          }
        }
      }
      const stopped = await this.waitForHandoffStop(sessionId, runningChildren)
      if (!stopped.ok) {
        return { ok: false, error: 'handoff-stop-failed', detail: stopped.detail }
      }
      const afterStop = await this.collectActiveHandoffChildren(sessionId, Date.now())
      const stillRunning = afterStop.active.filter(child => this.isHandoffAgentRunning(child.id))
      if (stillRunning.length > 0) {
        return {
          ok: false, error: 'handoff-stop-failed',
          detail: stillRunning.map(child => child.id).join(','),
        }
      }

      const workspaceRegistry = this.dshService('workspaceRegistry')
      let workspaceId
      try {
        const workspace = workspaceRegistry !== undefined && typeof workspaceRegistry.resolveBySession === 'function'
          ? workspaceRegistry.resolveBySession(sessionId) : undefined
        if (workspace !== undefined && typeof workspace.id === 'string' && workspace.id.length > 0) workspaceId = workspace.id
      } catch { /* fall back to the working directory */ }
      const live = this.ctx.sessions.get(sessionId)
      const presets = this.dshService('agentPresets')
      let agentPreset
      try {
        const preset = presets !== undefined && typeof presets.presetForSession === 'function' ? presets.presetForSession(live) : null
        if (typeof preset === 'string' && preset.length > 0) agentPreset = preset
      } catch { /* use the workspace/default preset */ }
      let created
      try {
        const location = workspaceId !== undefined ? { workspaceId } : { cwd: preview.cwd }
        created = await controller.create({
          ...location,
          ...(agentPreset === undefined ? {} : { agentPreset }),
        })
      } catch (error) {
        return { ok: false, error: 'handoff-create-failed', detail: String(error?.message ?? error), stopped: true }
      }
      const newSessionId = created?.sessionId
      if (typeof newSessionId !== 'string' || newSessionId.length === 0) {
        return { ok: false, error: 'handoff-create-failed', detail: 'empty session id', stopped: true }
      }
      try {
        await controller.prompt({
          requestId: randomUUID(),
          sessionId: newSessionId,
          mode: 'queue',
          content: [{ type: 'text', text: preview.promptPreview }],
        }, AbortSignal.timeout(60000))
      } catch (error) {
        return {
          ok: false, error: 'handoff-prompt-failed', detail: String(error?.message ?? error),
          newSessionId, stopped: true,
        }
      }
      return { ...preview, ok: true, newSessionId, stopped: true }
    } finally {
      this.handoffInFlight.delete(sessionId)
    }
  }

  /**
   * Explicit manual compaction through the built-in compaction service. A
   * press while the agent is busy is queued and executed by handleAgentIdle as
   * soon as the current turn finishes. Otherwise the conservative selector is
   * tried first, then the forced balanced ranges described above.
   */
  async compactNow(request) {
    const sessionId = request?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      throw new RemoteError('gateway/bad-request', 'token-forecast: request needs sessionId', {})
    }
    const agents = this.dshService('agents')
    const agent = agents !== undefined && typeof agents.get === 'function' ? agents.get(sessionId) : undefined
    const compaction = this.getCompactionService(agent)
    this.recordCompactionDebug(agent, {
      phase: 'request-enter',
      hostRevision: COMPACTION_HOST_REVISION,
      requestedSessionId: sessionId,
      compactionApi: compaction === undefined || compaction === null ? null : {
        compactNow: typeof compaction.compactNow === 'function',
        compactRange: typeof compaction.compactRange === 'function',
        routedBudgets: typeof compaction.routedBudgets === 'function',
        runMaintenance: typeof agent?.runMaintenance === 'function',
      },
    })
    if (compaction === undefined || typeof compaction.compactNow !== 'function') {
      return { ok: false, compacted: false, error: 'compaction-unavailable', hostRevision: COMPACTION_HOST_REVISION }
    }
    if (agent === undefined) {
      this.recordCompactionDebug(undefined, { phase: 'lookup', outcome: 'agent-unavailable', requestedSessionId: sessionId })
      return { ok: false, compacted: false, error: 'agent-unavailable', hostRevision: COMPACTION_HOST_REVISION }
    }
    if (this.pendingManualCompactions.has(sessionId)) {
      this.recordCompactionDebug(agent, { phase: 'request', outcome: 'already-scheduled' })
      return { ok: true, compacted: false, scheduled: true, hostRevision: COMPACTION_HOST_REVISION }
    }
    const outcome = await this.compactAgentNow(agent)
    if (outcome?.busy === true) {
      this.pendingManualCompactions.add(sessionId)
      this.recordCompactionDebug(agent, { phase: 'request', outcome: 'scheduled-busy' })
      return { ok: true, compacted: false, scheduled: true, hostRevision: COMPACTION_HOST_REVISION }
    }
    this.recordCompactionDebug(agent, { phase: 'request', outcome: outcome?.ok === true ? (outcome.compacted ? 'compacted' : 'no-range') : 'error', error: outcome?.error ?? null, forced: outcome?.forced === true })
    return { ...outcome, hostRevision: COMPACTION_HOST_REVISION }
  }

  /**
   * Close one in-chat notice with its × button. The settings stay unchanged.
   * A dismissed info notice returns only with a new user message; a dismissed
   * warning stays hidden for the current request, while a new, stronger
   * increase step gets its own id and can warn again.
   */
  async dismissNotice(request) {
    const sessionId = request?.sessionId
    const noticeId = request?.noticeId
    if (typeof sessionId !== 'string' || sessionId.length === 0 || typeof noticeId !== 'string' || noticeId.length === 0 || noticeId.length > 200) {
      throw new RemoteError('gateway/bad-request', 'token-forecast: dismissNotice needs sessionId and noticeId', {})
    }
    const tracker = this.trackers.get(sessionId)
    if (tracker !== undefined) tracker.dismissed.add(noticeId)
    return { dismissed: true, noticeId }
  }

  async clearChronology(request) {
    const sessionId = request?.sessionId
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      throw new RemoteError('gateway/bad-request', 'token-forecast: request needs sessionId', {})
    }
    const previous = this.chronology.get(sessionId) ?? []
    this.chronology.delete(sessionId)
    try { await this.persistChronology() } catch (error) {
      this.chronology.set(sessionId, previous)
      throw new RemoteError('tokenForecast/save-failed', `token-forecast: could not clear chronology: ${String(error)}`, {})
    }
    return { cleared: previous.length }
  }

  /* ------------------------ optional agent chronology -------------------- */

  buildChronologyTool() {
    return defineTool({
      name: 'record_expense_chronology',
      description: 'Append one entry to the agent-maintained token expense chronology of this chat. Call it once after finishing a user request while the expense chronology is enabled. The plugin fills in actual tokens, CNY cost, and time automatically.',
      parameters: {
        note: {
          type: 'string',
          required: true,
          description: 'A concise summary in the user\'s language of what was done in the finished request.',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            recorded: { type: 'boolean', required: true },
            entryId: { type: 'string', required: true },
            entryCount: { type: 'integer', required: true },
          },
        },
        render: (_args, value) => [{ type: 'text', text: `Expense chronology updated (${value.entryCount} entries).` }],
      },
      execute: async (args, exec) => {
        const agent = exec.agent
        const sessionId = agent?.id ?? agent?.session?.id
        if (typeof sessionId !== 'string' || sessionId.length === 0) {
          throw new Error('record_expense_chronology requires an owning agent session')
        }
        const note = typeof args?.note === 'string' ? args.note.trim() : ''
        if (note.length === 0) throw new Error('record_expense_chronology: note must be a non-empty string')
        const entry = await this.recordChronology(sessionId, note)
        return { recorded: true, entryId: entry.id, entryCount: entry.entryCount }
      },
    })
  }

  async recordChronology(sessionId, note) {
    const now = Date.now()
    const analysis = await this.getAnalysis(sessionId, now)
    const humanTurns = analysis.turns.filter(turn => turn.userMessages.length > 0)
    const target = analysis.openTurn ?? humanTurns[humanTurns.length - 1]
    const subCtx = await this.collectSubagents(sessionId, now)
    const aggregation = this.aggregateSubagents(analysis, subCtx, now)
    const subUsage = target === undefined ? undefined : aggregation.attributed.get(target.turn)
    const mainCostCny = target?.usage.costCny ?? 0
    const subagentCostCny = subUsage?.costCny ?? 0
    const costCny = mainCostCny + subagentCostCny
    const tokens = (target?.usage.totalTokens ?? 0) + (subUsage?.totalTokens ?? 0)
    const calls = (target?.calls ?? 0) + (subUsage?.calls ?? 0)
    const balanceCny = this.balance.status === 'ready' ? this.balance.totalCny : null
    const entry = {
      id: randomUUID(),
      time: now,
      turn: target?.turn ?? null,
      note: note.length > 2000 ? note.slice(0, 1999) + '…' : note,
      tokens,
      costCny,
      calls,
      mainCostCny,
      subagentCostCny,
      balanceCny,
    }
    const entries = this.chronology.get(sessionId) ?? []
    entries.push(entry)
    if (entries.length > 500) entries.splice(0, entries.length - 500)
    this.chronology.set(sessionId, entries)
    await this.persistChronology()
    return { ...entry, entryCount: entries.length }
  }

  syncChronologyFeature() {
    if (this.disposed) return
    const enabled = this.settings.agentChronology === true
    if (enabled && this.featureDisposers.length === 0) {
      try {
        const offPrompt = this.ctx.systemPrompt.section({
          name: 'token-forecast:expense-chronology',
          order: 910,
          interpolate: false,
          retirement: 'Token expense chronology is disabled. Stop recording it.',
          text: '## Token expense chronology\nThe user enabled the optional token-expense chronology. After you finish each user request, call record_expense_chronology exactly once with a short note in the user\'s language describing what was done. The tool records actual token counts and CNY cost itself. Do not call it for intermediate steps.',
        })
        const offTool = this.ctx.tools.register(this.buildChronologyTool())
        this.featureDisposers = [() => { try { offTool() } catch { /* ignore */ } }, () => { try { offPrompt() } catch { /* ignore */ } }]
      } catch (error) {
        this.disposeChronologyFeature()
        try { this.ctx.logger?.warn?.(`token-forecast: could not enable agent chronology: ${String(error)}`) } catch { /* ignore */ }
      }
    } else if (!enabled && this.featureDisposers.length > 0) {
      this.disposeChronologyFeature()
    }
  }

  disposeChronologyFeature() {
    for (const dispose of this.featureDisposers.splice(0).reverse()) {
      try { dispose() } catch { /* ignore */ }
    }
  }
}
