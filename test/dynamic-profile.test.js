import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { UsageIndex } from '../usage-index.js'
import { DEFAULT_SETTINGS, normalizeSettings, mergeSettingsPatch, publicSettings } from '../settings.js'
import { TYPERT } from '../typert.host.js'

const indexSource = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
const clientSource = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function sessionRecords(id, { parentSession, delegationDepth, costCny, turns = 1 } = {}) {
  const header = { type: 'session', id, ...(parentSession ? { parentSession } : {}) }
  if (Number.isInteger(delegationDepth)) header.delegationDepth = delegationDepth
  const records = [header]
  for (let turn = 1; turn <= turns; turn += 1) {
    records.push({ type: 'user/message', turn, time: 1000 * turn, data: { message: { content: [{ type: 'text', text: 'task ' + turn }] } } })
    records.push({
      type: 'assistant/usage', turn, time: 1000 * turn + 500,
      data: { usage: { inputTokens: 100, outputTokens: 50, costCny: costCny ?? 0.1 }, message: { model: 'deepseek-chat' } },
    })
  }
  return records
}

function writeSession(dir, name, records, zstd = false) {
  const jsonl = records.map(row => JSON.stringify(row)).join('\n') + '\n'
  const file = join(dir, zstd && !name.endsWith('.zstd') ? `${name}.zstd` : name)
  writeFileSync(file, zstd ? zstdCompressSync(Buffer.from(jsonl)) : jsonl)
  return file
}

test('UsageIndex.scan keeps per-file cache and reuses unchanged logs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tf-usage-'))
  try {
    writeSession(dir, 'session.v4.jsonl', sessionRecords('s1', { costCny: 0.5, turns: 2 }))
    const index = new UsageIndex(dir)
    const first = await index.scan()
    assert.equal(index.lastStats.changed, 1)
    assert.equal(index.lastStats.files, 1)
    const nodes = first
    assert.equal(nodes.length, 1)
    assert.equal(nodes[0].id, 's1')
    assert.equal(nodes[0].depth, 0)

    const second = await index.scan()
    assert.equal(index.lastStats.changed, 0, 'unchanged log is not re-read')
    assert.deepEqual(second.map(n => n.id), ['s1'])

    writeSession(dir, 'session.v4.jsonl', sessionRecords('s1', { costCny: 0.7, turns: 3 }))
    await index.scan()
    assert.equal(index.lastStats.changed, 1, 'changed log is re-read')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('UsageIndex handles compressed logs, subagents and deleted logs', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tf-usage-'))
  try {
    mkdirSync(join(dir, 'child'), { recursive: true })
    writeSession(dir, 'session.v4.jsonl.zstd', sessionRecords('root', { costCny: 0.5, turns: 1 }), true)
    writeSession(join(dir, 'child'), 'session.v4.jsonl', sessionRecords('child', { parentSession: 'root', delegationDepth: 1, costCny: 0.2, turns: 1 }))
    const index = new UsageIndex(dir)
    const nodes = await index.scan()
    assert.equal(nodes.length, 2)
    assert.ok(nodes.some(node => node.id === 'root' && node.depth === 0))
    assert.ok(nodes.some(node => node.id === 'child' && node.parentSession === 'root' && node.depth === 1))

    rmSync(join(dir, 'child'), { recursive: true, force: true })
    const after = await index.scan()
    assert.equal(after.length, 1, 'deleted logs are dropped from the index')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('UsageIndex rebuilds a file whose mtime changes without size change', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tf-usage-'))
  try {
    const file = writeSession(dir, 'session.v4.jsonl', sessionRecords('s1', { costCny: 0.1, turns: 1 }))
    const index = new UsageIndex(dir)
    await index.scan()
    const future = new Date(Date.now() + 5000)
    utimesSync(file, future, future)
    await index.scan()
    assert.equal(index.lastStats.changed, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('dynamic settings load with safe defaults and public settings include them', () => {
  assert.equal(DEFAULT_SETTINGS.dynamicProfile, false)
  assert.equal(DEFAULT_SETTINGS.notifySubagentPeak, true)
  const settings = normalizeSettings({})
  assert.equal(settings.dynamicProfile, false)
  assert.equal(settings.notifySubagentPeak, true)
  const complete = publicSettings(normalizeSettings({ dynamicProfile: true, notifySubagentPeak: false }))
  assert.equal(complete.dynamicProfile, true)
  assert.equal(complete.notifySubagentPeak, false)
  const patched = mergeSettingsPatch(normalizeSettings({}), { dynamicProfile: true })
  assert.equal(patched.dynamicProfile, true)
  assert.equal(patched.notifySubagentPeak, true)
})

test('Typert settings boundary exposes the new boolean fields', () => {
  const descriptor = TYPERT.invocations.find(item => item.method === 'saveSettings')
  const parse = descriptor.parameters[0].codec.create().parse
  const schema = descriptor.parameters[0].codec.jsonSchema.properties.settings
  for (const key of ['dynamicProfile', 'notifySubagentPeak', 'subagentsEnabled']) {
    assert.equal(schema.properties[key]?.type, 'boolean')
    assert.deepEqual(parse({ settings: { [key]: true } }), { settings: { [key]: true } })
    assert.throws(() => parse({ settings: { [key]: 'yes' } }))
  }
})

test('index source wires debounced, start-time and mode-transition recalculation', () => {
  assert.ok(indexSource.includes('DYNAMIC_DEBOUNCE_MS'))
  assert.ok(indexSource.includes('DYNAMIC_MIN_INTERVAL_MS'))
  assert.ok(indexSource.includes('DYNAMIC_STARTUP_DELAY_MS'))
  assert.ok(indexSource.includes('scheduleDynamicRecalc(DYNAMIC_STARTUP_DELAY_MS)'))
  assert.ok(indexSource.includes('noteUsageEvent()'))
  assert.ok(indexSource.includes("if (this.settings.dynamicProfile !== true) return 'dynamic-off'"))
  assert.ok(indexSource.includes("source: 'dynamic-spend'"))
  assert.ok(indexSource.includes('this.usageIndex.scan({ sessionsDir })'))
})

test('dynamic recalculation skips user-pinned SmartECO fields', () => {
  const dynamic = indexSource.slice(indexSource.indexOf('  async refreshDynamicThresholds()'), indexSource.indexOf('  /** Bound spend-derived thresholds'))
  assert.ok(dynamic.includes('new Set(this.smartManualOverrides)'))
  assert.ok(dynamic.includes('!locked.has(key)'))
  assert.ok(indexSource.includes('smart-overrides.json'))
  assert.ok(indexSource.includes('trackSmartManualOverrides(previousOverrides, {'))
})

test('client exposes SmartECO dynamic toggle and consolidates all notifications on the Forecast tab', () => {
  assert.ok(clientSource.includes("id: 'tf-dynamic-profile'"))
  assert.ok(clientSource.includes("id: 'tf-dynamic-profile'") && !clientSource.includes("disabled: busy || settings.smartModeProfile !== 'auto'"))
  assert.ok(clientSource.includes('client.saveSettings({ dynamicProfile: value })'))
  const notifications = clientSource.slice(clientSource.indexOf('function NotificationsCard('), clientSource.indexOf('function PeakTab('))
  for (const field of ['notifyEachRequest', 'notifyTurnBudget', 'notifySessionBudget', 'warnExceed', 'warnPeak', 'notifyContextPressure', 'notifyLoop', 'notifySubagentPeak']) {
    assert.ok(notifications.includes(field), `notifications card controls ${field}`)
  }
  // «Уведомление о повышении» is its own card and owns the warnIncrease switch.
  const increaseCard = clientSource.slice(clientSource.indexOf('function SettingsCard('), clientSource.indexOf('function BalanceCard('))
  assert.ok(clientSource.includes("settingsTitle: 'Уведомление о повышении'"))
  assert.ok(increaseCard.includes("id: 'tf-warn-increase'") && increaseCard.includes('draft.warnIncrease'))
  assert.ok(!notifications.includes("'warnIncrease'"), 'warnIncrease is not duplicated in the Notifications card')
  assert.ok(clientSource.includes("h(NotificationsCard, { data, client, t, cardRef: settingsRef })"))
  // Notification switches must not stay on the Control tab.
  const contextCard = clientSource.slice(clientSource.indexOf('function ContextCard('), clientSource.indexOf('function SmartModeCard('))
  assert.ok(!contextCard.includes('notifyContextPressure'))
  const controlSettings = clientSource.slice(clientSource.indexOf('function ControlSettingsCard('), clientSource.indexOf('function BenchmarkCard('))
  assert.ok(!controlSettings.includes('notifyContextPressure') && !controlSettings.includes('notifySubagentPeak'))
  // Control keeps enforcement rules only: no "warn" choices that would act as hidden notifications.
  assert.ok(!controlSettings.slice(controlSettings.indexOf("select('budgetMode'"), controlSettings.indexOf("select('loopPolicy'")).includes('optionWarn'))
  assert.ok(!controlSettings.slice(controlSettings.indexOf("select('loopPolicy'")).includes("labelKey: 'optionWarn'"))
})

test('session-budget and repeated-call alerts are gated by their notification switches', () => {
  assert.ok(indexSource.includes('alertVisible(settings.notifySessionBudget)'))
  assert.ok(indexSource.includes('alertVisible(settings.notifyTurnBudget)'))
  assert.ok(indexSource.includes("settings.notifyLoop !== false && analysis.loop.currentStreak >= settings.loopRepeatThreshold"))
  assert.ok(indexSource.includes("settings.notifySubagentPeak !== false && settings.subagentPeakPolicy !== 'deny'"))
  // SmartECO presets must not offer "warn" enforcement for these controls.
  const policies = readFileSync(new URL('../mode-policies.js', import.meta.url), 'utf8').split('const SMART_PRESETS =')[1].split('function numericOr')[0]
  assert.ok(!/budgetMode:\s*'warn'/.test(policies))
  assert.ok(!/loopPolicy:\s*'warn'/.test(policies))
  assert.ok(!/subagentPeakPolicy:\s*'warn'/.test(policies))
  // Legacy 'warn' enforcement values must normalize instead of silently re-enabling alerts.
  const settings = readFileSync(new URL('../settings.js', import.meta.url), 'utf8')
  assert.ok(settings.includes("key === 'budgetMode' && source[key] === 'warn') result[key] = 'stop'"))
  assert.ok(settings.includes("key === 'loopPolicy' && source[key] === 'warn') result[key] = 'off'"))
  assert.ok(settings.includes("key === 'subagentPeakPolicy' && source[key] === 'warn') result[key] = 'allow'"))
})
