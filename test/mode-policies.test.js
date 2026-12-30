import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSettings } from '../settings.js'
import {
  SMART_POLICY_IDS, SMART_NUMERIC_FIELDS, CONTEXT_NUMERIC_FIELDS, SMART_CONTROL_FIELDS,
  buildSmartPolicyPreset, applyPolicyPresets,
} from '../mode-policies.js'

const custom = normalizeSettings({
  turnWarnCny: 9.5, turnStopCny: 19, sessionWarnCny: 77, sessionStopCny: 777,
  increaseThresholdCny: 8, loopRepeatThreshold: 9, subagentMaxCalls: 99,
  subagentWarnCny: 7, subagentStopCny: 11, toolOutputWarnChars: 44444,
  toolOutputMaxChars: 22222, toolOutputMaxLines: 222, toolOutputMaxTokens: 2222,
  contextWarnRatio: 0.33, contextCompactRatio: 0.44, compactMode: 'warn',
  toolOutputMode: 'warn', readRequireRange: false, notifyContextPressure: false,
  smartContextGoalAnchor: false, smartContextMaxInjectionsPerTurn: 0,
})

test('automatic SmartECO policies carry their own numbers; manual preserves everything', () => {
  assert.deepEqual([...SMART_POLICY_IDS], ['auto', 'max-savings', 'balanced', 'quality', 'manual'])
  assert.deepEqual(buildSmartPolicyPreset('manual'), {})
  for (const policy of SMART_POLICY_IDS.filter(item => item !== 'manual')) {
    const preset = buildSmartPolicyPreset(policy, { turnWarnCny: 2.25, turnStopCny: 4.5, subagentMaxCalls: 55 })
    for (const key of SMART_NUMERIC_FIELDS) assert.ok(Object.hasOwn(preset, key), `${policy} sets ${key}`)
    for (const key of CONTEXT_NUMERIC_FIELDS) assert.ok(Object.hasOwn(preset, key), `${policy} sets ${key}`)
    for (const key of SMART_CONTROL_FIELDS) assert.ok(Object.hasOwn(preset, key), `${policy} sets ${key}`)
  }
  const savings = buildSmartPolicyPreset('max-savings')
  const balanced = buildSmartPolicyPreset('balanced')
  const quality = buildSmartPolicyPreset('quality')
  assert.ok(savings.turnStopCny < balanced.turnStopCny && balanced.turnStopCny < quality.turnStopCny)
  assert.ok(savings.toolOutputMaxChars < balanced.toolOutputMaxChars && balanced.toolOutputMaxChars < quality.toolOutputMaxChars)
  assert.equal(savings.budgetMode, 'stop')
  assert.equal(quality.budgetMode, 'off')
  assert.equal(savings.loopPolicy, 'deny')
  assert.equal(quality.loopPolicy, 'deny')
  assert.equal(savings.subagentPeakPolicy, 'deny')
  assert.equal(quality.subagentPeakPolicy, 'deny')
})

test('automatic policies own every control field, including toggles, launcher and extra patterns', () => {
  for (const key of ['tokenLimitsEnabled', 'readRequireRange', 'handoffHeavyRun', 'handoffChecks',
    'budgetMode', 'compactMode', 'toolOutputMode', 'loopPolicy', 'subagentPeakPolicy', 'handoffLauncher',
    'heavyCommandPatterns', 'checksCommandPatterns']) {
    assert.ok(SMART_CONTROL_FIELDS.includes(key), `SMART_CONTROL_FIELDS includes ${key}`)
  }
  const savings = buildSmartPolicyPreset('max-savings')
  assert.equal(savings.tokenLimitsEnabled, true)
  assert.equal(savings.handoffHeavyRun, true)
  assert.equal(savings.handoffChecks, true)
  assert.equal(savings.handoffLauncher, 'bat')
  assert.equal(savings.heavyCommandPatterns, '')
  assert.equal(savings.checksCommandPatterns, '')
  const quality = buildSmartPolicyPreset('quality')
  assert.equal(quality.tokenLimitsEnabled, false)
  assert.equal(quality.readRequireRange, false)
  assert.equal(quality.handoffHeavyRun, false)
  assert.equal(quality.handoffChecks, false)
  // Applying a policy overwrites user-entered patterns/toggles; manual preserves them.
  const custom = normalizeSettings({ heavyCommandPatterns: 'my build', checksCommandPatterns: 'my check', tokenLimitsEnabled: false, handoffHeavyRun: false })
  const applied = applyPolicyPresets(custom, { applySmart: true, smartPolicy: 'max-savings' })
  assert.equal(applied.tokenLimitsEnabled, true)
  assert.equal(applied.handoffHeavyRun, true)
  assert.equal(applied.heavyCommandPatterns, '')
  assert.equal(applied.checksCommandPatterns, '')
  assert.deepEqual(applyPolicyPresets(custom, { applySmart: true, smartPolicy: 'manual' }), custom)
})

test('SmartECO auto uses spend-derived thresholds and falls back for invalid values', () => {
  const thresholds = {
    increaseThresholdCny: 1.75, turnWarnCny: 0.95, turnStopCny: 2.4, sessionWarnCny: 10.5, sessionStopCny: 63,
    subagentMaxCalls: 31, subagentWarnCny: 0.8, subagentStopCny: 1.9,
  }
  const auto = buildSmartPolicyPreset('auto', thresholds)
  for (const [key, value] of Object.entries(thresholds)) assert.equal(auto[key], value)
  assert.equal(auto.budgetMode, 'stop')
  assert.equal(auto.loopPolicy, 'deny')
  assert.equal(auto.toolOutputMode, 'trim')
  const fallback = buildSmartPolicyPreset('auto', { turnStopCny: -1 })
  assert.equal(fallback.turnStopCny, 3)
})

test('automatic SmartECO policy applies its complete preset; manual preserves every user value', () => {
  const smart = applyPolicyPresets(custom, {
    applySmart: true, smartPolicy: 'max-savings',
  })
  assert.equal(smart.turnWarnCny, 0.8)
  assert.equal(smart.contextWarnRatio, 0.5)
  assert.equal(smart.toolOutputMaxChars, 7000)
  assert.equal(smart.toolOutputMode, 'trim')
  assert.equal(smart.readRequireRange, true)
  assert.equal(smart.subagentPeakPolicy, 'deny')
  assert.deepEqual(applyPolicyPresets(custom, { applySmart: true, smartPolicy: 'manual' }), custom)
  assert.deepEqual(applyPolicyPresets(custom), custom)
})

test('automatic policies never change notification or user-facing feature toggles', () => {
  const raw = normalizeSettings({
    warnIncrease: false, warnExceed: false, warnPeak: true,
    notifyEachRequest: false, notifyContextPressure: false, notifySubagentPeak: false,
    notifySessionBudget: false, notifyTurnBudget: false, notifyLoop: false,
    agentChronology: true,
  })
  for (const policy of SMART_POLICY_IDS) {
    const preset = buildSmartPolicyPreset(policy)
    for (const key of ['warnIncrease', 'warnExceed', 'warnPeak', 'notifyEachRequest', 'notifyContextPressure', 'notifySubagentPeak', 'notifySessionBudget', 'notifyTurnBudget', 'notifyLoop', 'agentChronology']) {
      assert.ok(!Object.hasOwn(preset, key), `${policy} must not set ${key}`)
    }
    const applied = applyPolicyPresets(raw, { applySmart: true, smartPolicy: policy })
    assert.equal(applied.warnIncrease, false)
    assert.equal(applied.warnExceed, false)
    assert.equal(applied.notifyEachRequest, false)
    assert.equal(applied.notifyContextPressure, false)
    assert.equal(applied.notifySubagentPeak, false)
    assert.equal(applied.notifySessionBudget, false)
    assert.equal(applied.notifyTurnBudget, false)
    assert.equal(applied.notifyLoop, false)
    assert.equal(applied.agentChronology, true)
  }
})
