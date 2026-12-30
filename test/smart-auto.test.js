import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  AUTO_MODE_THRESHOLDS,
  SMART_AUTO_MODE_FIELDS,
  deriveSmartAutoModes,
  normalizeAutoModeSignals,
} from '../smart-auto.js'
import { buildSmartPolicyPreset, applyPolicyPresets } from '../mode-policies.js'
import { normalizeSettings } from '../settings.js'

const fullSignals = {
  heavyCommands: 2,
  checkCommands: 1,
  repeatMaxStreak: 3,
  largeReadWithoutRange: 1,
  maxToolOutputChars: 20_001,
  maxToolOutputLines: 401,
  maxTurnCostCny: 0.5,
  maxSessionCostCny: 0.5,
  maxTurnTokens: 250_000,
  maxSessionTokens: 2_000_000,
}

test('automatic SmartECO selects the listed controls from chat-history evidence and always denies peak subagents', () => {
  assert.deepEqual([...SMART_AUTO_MODE_FIELDS], [
    'handoffHeavyRun', 'handoffChecks', 'subagentPeakPolicy', 'loopPolicy',
    'readRequireRange', 'toolOutputMode', 'tokenLimitsEnabled', 'budgetMode',
  ])
  const quiet = deriveSmartAutoModes({})
  assert.deepEqual(quiet.modes, {
    handoffHeavyRun: false,
    handoffChecks: false,
    subagentPeakPolicy: 'deny',
    loopPolicy: 'off',
    readRequireRange: false,
    toolOutputMode: 'warn',
    tokenLimitsEnabled: false,
    budgetMode: 'off',
  })
  const active = deriveSmartAutoModes(fullSignals)
  assert.deepEqual(active.modes, {
    handoffHeavyRun: true,
    handoffChecks: true,
    subagentPeakPolicy: 'deny',
    loopPolicy: 'deny',
    readRequireRange: true,
    toolOutputMode: 'trim',
    tokenLimitsEnabled: true,
    budgetMode: 'stop',
  })
  assert.equal(active.evidence.heavyCommands, 2)
})

test('automatic SmartECO mode boundaries are deterministic and never negative', () => {
  const at = signals => deriveSmartAutoModes(signals).modes
  assert.equal(at({ repeatMaxStreak: 2 }).loopPolicy, 'off')
  assert.equal(at({ repeatMaxStreak: 3 }).loopPolicy, 'deny')
  assert.equal(at({ maxToolOutputChars: AUTO_MODE_THRESHOLDS.maxToolOutputChars }).toolOutputMode, 'warn')
  assert.equal(at({ maxToolOutputChars: AUTO_MODE_THRESHOLDS.maxToolOutputChars + 1 }).toolOutputMode, 'trim')
  assert.equal(at({ maxToolOutputLines: AUTO_MODE_THRESHOLDS.maxToolOutputLines }).toolOutputMode, 'warn')
  assert.equal(at({ maxToolOutputLines: AUTO_MODE_THRESHOLDS.maxToolOutputLines + 1 }).toolOutputMode, 'trim')
  assert.equal(at({ maxTurnTokens: AUTO_MODE_THRESHOLDS.turnTokens - 1 }).tokenLimitsEnabled, false)
  assert.equal(at({ maxTurnTokens: AUTO_MODE_THRESHOLDS.turnTokens }).tokenLimitsEnabled, true)
  assert.equal(at({ maxSessionTokens: AUTO_MODE_THRESHOLDS.sessionTokens - 1 }).tokenLimitsEnabled, false)
  assert.equal(at({ maxSessionTokens: AUTO_MODE_THRESHOLDS.sessionTokens }).tokenLimitsEnabled, true)
  assert.equal(at({}).subagentPeakPolicy, 'deny')
  assert.equal(at({ heavyCommands: 100, checkCommands: 100 }).subagentPeakPolicy, 'deny')
  assert.equal(at({ maxTurnCostCny: 0.0001 }).budgetMode, 'stop')
  assert.equal(at({ maxSessionCostCny: 0.0001 }).budgetMode, 'stop')
  assert.deepEqual(normalizeAutoModeSignals({ heavyCommands: -5, checkCommands: '2', repeatMaxStreak: NaN }), {
    heavyCommands: 0, checkCommands: 2, repeatMaxStreak: 0, largeReadWithoutRange: 0,
    maxToolOutputChars: 0, maxToolOutputLines: 0, maxTurnCostCny: 0, maxSessionCostCny: 0,
    maxTurnTokens: 0, maxSessionTokens: 0,
  })
})

test('auto policy uses history-derived modes while explicit policies and manual keep their contracts', () => {
  const thresholds = { turnWarnCny: 1.75, subagentMaxCalls: 31 }
  const modes = deriveSmartAutoModes(fullSignals).modes
  const auto = buildSmartPolicyPreset('auto', thresholds, modes)
  for (const key of SMART_AUTO_MODE_FIELDS) assert.equal(auto[key], modes[key], `auto overrides ${key}`)
  assert.equal(auto.turnWarnCny, 1.75)
  assert.equal(auto.subagentMaxCalls, 31)
  // Fields outside the requested eight stay on the normal automatic preset.
  assert.equal(auto.contextWarnRatio, 0.6)
  assert.equal(auto.contextCompactRatio, 0.75)
  assert.equal(auto.compactMode, 'auto')
  assert.equal(auto.handoffLauncher, 'bat')
  assert.equal(auto.toolOutputMaxChars, 16000)
  // Explicit policies keep their fixed presets even when mode evidence is supplied.
  assert.equal(buildSmartPolicyPreset('max-savings', null, modes).tokenLimitsEnabled, true)
  assert.equal(buildSmartPolicyPreset('quality', null, modes).budgetMode, 'off')
  assert.equal(buildSmartPolicyPreset('quality', null, modes).handoffHeavyRun, false)
  assert.equal(buildSmartPolicyPreset('quality', null, modes).subagentPeakPolicy, 'deny')
  // The directive is enforced for every SmartECO path: the helper returns
  // deny for the automatic profile even if a stale/forged mode object says allow.
  assert.equal(buildSmartPolicyPreset('auto', null, { ...modes, subagentPeakPolicy: 'allow' }).subagentPeakPolicy, 'deny')
  assert.deepEqual(buildSmartPolicyPreset('manual', null, modes), {})
})

test('applyPolicyPresets applies automatic selections without touching notifications or SecContext', () => {
  const modes = deriveSmartAutoModes(fullSignals).modes
  const custom = normalizeSettings({ notifyLoop: false, notifyContextPressure: false, smartContextEnabled: false })
  const applied = applyPolicyPresets(custom, {
    applySmart: true, smartPolicy: 'auto', smartThresholds: { turnWarnCny: 1.75 }, smartAutoModes: modes,
  })
  for (const key of SMART_AUTO_MODE_FIELDS) assert.equal(applied[key], modes[key], key)
  assert.equal(applied.notifyLoop, false)
  assert.equal(applied.notifyContextPressure, false)
  assert.equal(applied.smartContextEnabled, false)
  // Manual and invalid mode values never overwrite user choices.
  const manual = applyPolicyPresets(custom, { applySmart: true, smartPolicy: 'manual', smartAutoModes: modes })
  assert.equal(manual.budgetMode, custom.budgetMode)
  const invalid = applyPolicyPresets(custom, {
    applySmart: true, smartPolicy: 'auto',
    smartAutoModes: { budgetMode: 'warn', tokenLimitsEnabled: 'yes', loopPolicy: 'deny' },
  })
  assert.notEqual(invalid.budgetMode, 'warn')
  assert.equal(invalid.tokenLimitsEnabled, custom.tokenLimitsEnabled)
  assert.equal(invalid.loopPolicy, 'deny')
  assert.equal(applied.subagentPeakPolicy, 'deny')
  assert.equal(applyPolicyPresets(custom, {
    applySmart: true, smartPolicy: 'auto', smartAutoModes: { ...modes, subagentPeakPolicy: 'allow' },
  }).subagentPeakPolicy, 'deny')
})

test('index wires history signals into SmartECO activation and switching to automatic', () => {
  const index = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const apply = index.slice(index.indexOf('  async applySmartMode()'), index.indexOf('  /* --------------------- dynamic SmartECO thresholds'))
  assert.ok(index.includes("from './smart-auto.js'"))
  assert.ok(apply.includes('{ includeSignals: true }'))
  assert.ok(apply.includes('deriveSmartAutoModes(scan.signals)'))
  assert.ok(apply.includes('smartAutoModes: derivedModes?.modes ?? null'))
  assert.ok(apply.includes('autoModes: derivedModes?.modes ?? null'))
  assert.ok(index.includes("this.aggregateSpendRecords(this.usageIndex.sessionsSync(), Date.now(), { includeSignals: true })"))
  assert.ok(index.includes('options.smartAutoModes = deriveSmartAutoModes(scan.signals).modes'))
  // Dynamic threshold refresh still recalculates just the numeric thresholds;
  // it does not silently flip user-visible modes during a working chat.
  const dynamic = index.slice(index.indexOf('  async refreshDynamicThresholds()'), index.indexOf('  /** Bound spend-derived thresholds'))
  assert.ok(!dynamic.includes('deriveSmartAutoModes'))
})
