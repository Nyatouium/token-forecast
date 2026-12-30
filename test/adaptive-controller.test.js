import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createAdaptiveState, evaluateAdaptiveController, summarizeAdaptiveState,
} from '../adaptive-controller.js'

test('controller is opt-in and disabled mode preserves configured policy', () => {
  const result = evaluateAdaptiveController({
    enabled: false, configuredProfile: 'quality',
    configuredContextProfile: 'full', task: { complexity: 'simple' },
  })
  assert.equal(result.profile, 'quality')
  assert.equal(result.contextProfile, 'full')
  assert.equal(result.reason, 'controller-disabled')
})

test('enabled AUTO selects profiles locally from task complexity', () => {
  const simple = evaluateAdaptiveController({
    enabled: true, configuredProfile: 'auto', configuredContextProfile: 'auto',
    task: { complexity: 'simple' }, previousState: createAdaptiveState(),
  })
  const complex = evaluateAdaptiveController({
    enabled: true, configuredProfile: 'auto', configuredContextProfile: 'auto',
    task: { complexity: 'complex' }, previousState: createAdaptiveState(),
  })
  assert.equal(simple.profile, 'max-savings')
  assert.equal(simple.contextProfile, 'economy')
  assert.equal(complex.profile, 'quality')
  assert.equal(complex.contextProfile, 'work')
})

test('quality regression rolls back to safe quality profile and remains sticky', () => {
  const failed = evaluateAdaptiveController({
    enabled: true, configuredProfile: 'max-savings',
    task: { complexity: 'simple' }, signals: { qualityRegression: true },
    previousState: createAdaptiveState(),
  })
  assert.equal(failed.profile, 'quality')
  assert.equal(failed.rolledBack, true)
  const next = evaluateAdaptiveController({
    enabled: true, configuredProfile: 'max-savings',
    task: { complexity: 'simple' }, previousState: failed,
  })
  assert.equal(next.profile, 'quality')
  assert.equal(next.rolledBack, true)
})

test('optimizer errors trigger rollback and state summary is safe', () => {
  const failed = evaluateAdaptiveController({
    enabled: true, task: { complexity: 'moderate' },
    signals: { optimizerError: true }, previousState: createAdaptiveState(),
  })
  const summary = summarizeAdaptiveState(failed)
  assert.equal(summary.rolledBack, true)
  assert.equal(summary.profile, 'quality')
  assert.equal(summary.reason, 'optimizer-error-rollback')
})


test('quality rollback overrides a prior savings profile and remains pinned to QUALITY', () => {
  const prior = { ...createAdaptiveState(), profile: 'max-savings', lastKnownGoodProfile: 'max-savings' }
  const failed = evaluateAdaptiveController({
    enabled: true, configuredProfile: 'max-savings', task: { complexity: 'simple' },
    signals: { qualityRegression: true }, previousState: prior,
  })
  assert.equal(failed.profile, 'quality')
  assert.equal(failed.contextProfile, 'work')
  const sticky = evaluateAdaptiveController({ enabled: true, configuredProfile: 'max-savings', task: { complexity: 'simple' }, previousState: failed })
  assert.equal(sticky.profile, 'quality')
})

test('manual policies are not replaced by adaptive complexity or pressure choices', () => {
  const result = evaluateAdaptiveController({
    enabled: true, configuredProfile: 'manual', configuredContextProfile: 'manual',
    task: { complexity: 'simple' },
    signals: { contextPressure: 0.95, costPressure: 0.95, tariffCostPressure: 0.95 },
    previousState: createAdaptiveState(),
  })
  assert.equal(result.profile, 'manual')
  assert.equal(result.contextProfile, 'manual')
  assert.equal(result.rolledBack, false)
})

test('the controller can react to tariff-priced cost pressure without relabelling it as billed', () => {
  const result = evaluateAdaptiveController({
    enabled: true, configuredProfile: 'balanced', configuredContextProfile: 'work',
    task: { complexity: 'moderate' }, signals: { tariffCostPressure: 0.95 },
    previousState: createAdaptiveState(),
  })
  assert.equal(result.profile, 'max-savings')
  assert.equal(result.contextProfile, 'economy')
  assert.equal(result.lastReason, 'cost-pressure-savings')
})
