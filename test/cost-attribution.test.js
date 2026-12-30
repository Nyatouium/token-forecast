import test from 'node:test'
import assert from 'node:assert/strict'
import { attributeTaskCosts, normalizeCostRow } from '../cost-attribution.js'

test('cost attribution sums only recognized verified component rows', () => {
  const result = attributeTaskCosts([
    { component: 'provider', source: 'provider-usage', amountCny: 1.2, referenceId: 'p1' },
    { component: 'subagent', source: 'subagent-provider-usage', amountCny: 0.3, referenceId: 's1' },
    { component: 'compaction', source: 'compaction-invoice', amountCny: 0.1, referenceId: 'c1' },
  ])
  assert.equal(result.complete, true)
  assert.equal(result.totalCostCny, 1.6)
  assert.equal(result.coverage, 1)
})

test('missing component keeps full task cost unknown', () => {
  const result = attributeTaskCosts([
    { component: 'provider', source: 'provider-usage', amountCny: 1, referenceId: 'p1' },
  ])
  assert.equal(result.complete, false)
  assert.equal(result.totalCostCny, null)
  assert.equal(result.components.compaction.costCny, null)
})

test('duplicate reference IDs are counted once across components', () => {
  const result = attributeTaskCosts([
    { component: 'provider', source: 'provider-usage', amountCny: 1, referenceId: 'same' },
    { component: 'subagent', source: 'subagent-provider-usage', amountCny: 2, referenceId: 'same' },
  ], { expectedComponents: ['provider'] })
  assert.equal(result.totalCostCny, 1)
  assert.equal(result.duplicateRows, 1)
})

test('untrusted source and invalid values are rejected', () => {
  assert.equal(normalizeCostRow({ component: 'provider', source: 'estimate', amountCny: 3, referenceId: 'x' }).verified, false)
  const result = attributeTaskCosts([{ component: 'provider', source: 'provider-invoice', amountCny: -2, referenceId: 'x' }])
  assert.equal(result.acceptedRows, 0)
  assert.equal(result.totalCostCny, null)
})
