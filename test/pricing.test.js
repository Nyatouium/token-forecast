import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeModelId, tariffAt } from '../pricing.js'

test('DeepSeek V4.1 Flash 1214 resolves to the Flash tariff', () => {
  assert.equal(normalizeModelId('deepseek-v4.1-flash-1214'), 'deepseek-flash')
  assert.equal(tariffAt('deepseek-v4.1-flash-1214', Date.UTC(2026, 0, 1)).verified, true)
})

test('unknown model is explicitly marked as unverified', () => {
  const tariff = tariffAt('vendor-unknown-model', Date.now())
  assert.equal(tariff.verified, false)
  assert.equal(tariff.originalModelId, 'vendor-unknown-model')
})
