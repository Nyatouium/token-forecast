import test from 'node:test'
import assert from 'node:assert/strict'
import { createQualityEvaluatorAdapter, evaluateQuality, getQualityEvaluatorStatus } from '../quality-evaluator.js'

test('quality evaluator requires a concrete adapter contract', () => {
  assert.throws(() => createQualityEvaluatorAdapter({ id: 'x' }), /requires id/)
})

test('trust is derived from local allow-list, not adapter claims', async () => {
  const adapter = createQualityEvaluatorAdapter({ id: 'reviewer-v1', rubricVersion: '2026-01', evaluate: async () => ({ score: 4.5, verified: true }) })
  assert.equal(getQualityEvaluatorStatus(adapter).verified, false)
  const result = await evaluateQuality(adapter, { artifact: 'structured-result' }, { trustedEvaluatorIds: ['reviewer-v1'], taskKey: 'task-1' })
  assert.equal(result.verified, true)
  assert.equal(result.score, 4.5)
  assert.equal(result.taskKey, 'task-1')
  assert.equal('rationale' in result, false)
})

test('untrusted adapter and malformed scores cannot produce verified evidence', async () => {
  const adapter = createQualityEvaluatorAdapter({ id: 'external', rubricVersion: 'r1', evaluate: async () => ({ score: 9, verified: true }) })
  const result = await evaluateQuality(adapter, {})
  assert.equal(result.available, false)
  assert.equal(result.reason, 'invalid-quality-score')
  assert.equal(result.verified, false)
})

test('adapter failures fail closed without throwing into task execution', async () => {
  const adapter = createQualityEvaluatorAdapter({ id: 'broken', rubricVersion: 'r1', evaluate: async () => { throw new Error('secret') } })
  const result = await evaluateQuality(adapter, {}, { trustedEvaluatorIds: ['broken'] })
  assert.equal(result.available, false)
  assert.equal(result.reason, 'quality-evaluator-error')
  assert.equal('error' in result, false)
})
