import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyCoreProtection, applyEffectiveControls, applySubagentControls, classifyTask, estimateTokensApprox, evaluateCompactionEconomics,
  resolveOptimizationPolicy, selectToolExcerpt, applyOptimizationGuards,
} from '../optimizer.js'

test('token estimate is local, positive and deterministic', () => {
  assert.equal(estimateTokensApprox(''), 0)
  assert.equal(estimateTokensApprox('hello world'), estimateTokensApprox('hello world'))
  assert.ok(estimateTokensApprox('Привет мир') > 0)
})

test('task classifier separates simple and code-heavy requests', () => {
  assert.equal(classifyTask('Привет, спасибо').complexity, 'simple')
  assert.equal(classifyTask('```js\\nfunction main() {}\\n```').complexity, 'complex')
})

test('AUTO policy maps task complexity to profiles without model calls', () => {
  const simple = resolveOptimizationPolicy('auto', 'auto', { complexity: 'simple', kind: 'simple' })
  const complex = resolveOptimizationPolicy('auto', 'auto', { complexity: 'complex', kind: 'programming' })
  assert.equal(simple.profile, 'max-savings')
  assert.equal(simple.contextProfile, 'economy')
  assert.equal(complex.profile, 'quality')
  assert.equal(complex.contextProfile, 'work')
})

test('tool excerpt preserves diagnostic lines and bounds output', () => {
  const source = ['header', ...Array.from({ length: 200 }, (_, i) => `line ${i}`), 'FATAL: compilation failed'].join('\\n')
  const excerpt = selectToolExcerpt(source, 500, 'terminal')
  assert.ok(excerpt.text.length <= 500)
  assert.match(excerpt.text, /FATAL: compilation failed/)
  assert.ok(excerpt.omittedChars > 0)
})

test('tool excerpt enforces the token budget using the local estimate', () => {
  const source = (`const api = ${JSON.stringify('x'.repeat(2000))}\n`).repeat(80) + 'FATAL: compile error'
  const excerpt = selectToolExcerpt(source, 100000, 'read', 6000)
  assert.ok(excerpt.omittedChars > 0)
  assert.ok(estimateTokensApprox(excerpt.text) <= 6000)
  assert.match(excerpt.text, /FATAL: compile error/)
})

test('compaction defers when estimated economics are negative', () => {
  const result = evaluateCompactionEconomics({
    usedTokens: 70000, contextWindow: 100000,
    averageStepCostCny: 0.00001, cacheHitRatio: 0.9,
  })
  assert.equal(result.decision, 'defer')
  assert.equal(result.estimate, 'heuristic-not-billed-usage')
})

test('compaction safety override at extreme context pressure', () => {
  const result = evaluateCompactionEconomics({
    usedTokens: 95000, contextWindow: 100000,
    averageStepCostCny: 0.00001, cacheHitRatio: 0.9,
  })
  assert.equal(result.decision, 'compact')
  assert.equal(result.reason, 'context-safety-threshold')
})

test('manual profile has no profile budget; only rollback safety lock pins quality', () => {
  const manual = resolveOptimizationPolicy('manual', 'manual', {})
  assert.deepEqual([manual.profile, manual.contextProfile, manual.outputTokenBudget], ['manual', 'manual', 0])
  const rollback = applyOptimizationGuards({ ...resolveOptimizationPolicy('balanced', 'economy', {}), safetyLock: true }, {})
  assert.deepEqual([rollback.profile, rollback.contextProfile, rollback.outputTokenBudget, rollback.safetyLock], ['quality', 'manual', 0, true])
  // Core protection must not nullify SmartECO: the selected profile remains active.
  const coreManual = applyOptimizationGuards(manual, { coreMode: true })
  assert.deepEqual([coreManual.profile, coreManual.contextProfile, coreManual.outputTokenBudget], ['manual', 'manual', 0])
  assert.equal(coreManual.safetyLock, undefined)
  const coreBalanced = applyOptimizationGuards(resolveOptimizationPolicy('balanced', 'economy', {}), { coreMode: true })
  assert.equal(coreBalanced.profile, 'balanced')
  assert.equal(applyOptimizationGuards(resolveOptimizationPolicy('balanced', 'economy', {}), {}).safetyLock, undefined)
})

test('core protection lifts budget and subagent floors while keeping modes and patterns', () => {
  const base = {
    coreMode: true, budgetMode: 'stop', turnWarnCny: 0.8, turnStopCny: 2, sessionWarnCny: 6, sessionStopCny: 30,
    tokenLimitsEnabled: true, turnStopTokens: 150000, sessionStopTokens: 1000000,
    subagentMaxCalls: 20, subagentWarnCny: 0.6, subagentStopCny: 1.2, subagentPeakPolicy: 'deny',
    loopPolicy: 'deny', handoffHeavyRun: true, heavyCommandPatterns: 'my build', checksCommandPatterns: 'my check',
  }
  const protectedSettings = applyCoreProtection(base)
  assert.equal(protectedSettings.turnWarnCny, 2.5)
  assert.equal(protectedSettings.turnStopCny, 8)
  assert.equal(protectedSettings.sessionWarnCny, 20)
  assert.equal(protectedSettings.sessionStopCny, 120)
  assert.equal(protectedSettings.turnStopTokens, 600000)
  assert.equal(protectedSettings.sessionStopTokens, 6000000)
  assert.equal(protectedSettings.subagentMaxCalls, 80)
  assert.equal(protectedSettings.subagentWarnCny, 2.5)
  assert.equal(protectedSettings.subagentStopCny, 5)
  // Modes, toggles and user patterns stay as configured.
  assert.equal(protectedSettings.budgetMode, 'stop')
  assert.equal(protectedSettings.subagentPeakPolicy, 'deny')
  assert.equal(protectedSettings.loopPolicy, 'deny')
  assert.equal(protectedSettings.tokenLimitsEnabled, true)
  assert.equal(protectedSettings.handoffHeavyRun, true)
  assert.equal(protectedSettings.heavyCommandPatterns, 'my build')
  assert.equal(protectedSettings.checksCommandPatterns, 'my check')
  assert.equal(applyCoreProtection({ ...base, coreMode: false }).turnStopCny, 2)
})

test('subagent group off neutralizes its enforcement without erasing stored values', () => {
  const stored = {
    coreMode: true, subagentsEnabled: false,
    subagentMaxCalls: 20, subagentWarnCny: 0.6, subagentStopCny: 1.2, subagentPeakPolicy: 'deny',
  }
  const effective = applyEffectiveControls(stored)
  assert.equal(effective.subagentMaxCalls, 0)
  assert.equal(effective.subagentWarnCny, 0)
  assert.equal(effective.subagentStopCny, 0)
  assert.equal(effective.subagentPeakPolicy, 'allow')
  // Stored values remain available for a later re-enable.
  assert.equal(stored.subagentMaxCalls, 20)
  assert.equal(stored.subagentWarnCny, 0.6)
  assert.equal(stored.subagentStopCny, 1.2)
  assert.equal(stored.subagentPeakPolicy, 'deny')
  // An enabled group keeps the existing core protection behavior.
  const enabled = { ...stored, subagentsEnabled: true }
  assert.equal(applySubagentControls(enabled), enabled)
  assert.equal(applyEffectiveControls(enabled).subagentMaxCalls, 80)
  assert.equal(applyEffectiveControls(enabled).subagentPeakPolicy, 'deny')
})
