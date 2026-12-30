import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const offer = client.slice(client.indexOf('    const reasoningOffRuntime ='), client.indexOf('    function SmartContextMenu('))

test('Token Forecast adds Off through the supported model-menu options slot', () => {
  assert.ok(client.includes("scope.slots.inject('conversation.input.model.options'"))
  assert.ok(client.includes("name: 'conversation.input.model.options', id: 'token-forecast-reasoning-off'"))
  assert.ok(client.includes("ctx.inject(['slots', 'modelDirectories']"))
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-model-selection'))
})

test('Off choice is limited to DeepSeek routes where the built-in effort list hides it', () => {
  assert.ok(offer.includes("group.id !== 'deepseek-account' && group.id !== 'deepseek-official'"))
  assert.ok(offer.includes("effort.id === 'off'"))
  assert.ok(offer.includes("button.setAttribute('role', 'menuitemradio')"))
  assert.ok(offer.includes("button.setAttribute('data-tf-reasoning-off-inline', '')"))
  assert.ok(offer.includes("rt.t('reasoningOffLabel')"))
})

test('Off submits through the shared session ModelDirectory and reports failure', () => {
  assert.ok(offer.includes('rt.directory.select({'))
  assert.ok(offer.includes("provider: current.provider, model: current.model, reasoningEffort: 'off'"))
  assert.ok(offer.includes('if (result?.ok) { rt.dismiss?.(); return }'))
  assert.ok(offer.includes("rt.reportFailure?.(rt.t('reasoningOffFailed'"))
  assert.ok(offer.includes('button.disabled = rt.locked'))
})

test('Off row is inserted directly into the effort pane without replacing ModelSelect', () => {
  assert.ok(!offer.includes("name: 'conversation.input.model'"))
  assert.ok(!client.includes("scope.slots.register({\n          name: 'conversation.input.model',"))
  assert.ok(offer.includes("document.querySelector('[data-model-menu][role=\"menu\"]')"))
  assert.ok(offer.includes('radios[0].parentElement?.insertBefore(button, radios[0])'))
  assert.ok(offer.includes('return null'))
  assert.ok(client.includes('.tf-model-off{') && client.includes('.tf-model-off-check{'))
})
