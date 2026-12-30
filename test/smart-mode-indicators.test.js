import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const css = client.slice(client.indexOf('    const CSS = ['), client.indexOf('    /* ------------------------------ remote client'))
const menu = client.slice(client.indexOf('    function SmartContextMenu('), client.indexOf('\n    /* ------------------------------- registration'))
const style = selector => {
  const line = css.split('\n').find(line => line.includes(selector))
  assert.ok(line, `missing CSS rule: ${selector}`)
  return line
}
const values = x => x.replaceAll(' ', '').split(',').map(Number)
const glow = line => line.match(/box-shadow:([^;}]+)/)[1].trim().split(/\s+/).slice(0, 4).map(part => Number.parseFloat(part))

// These are source-contract checks, not a live browser or settings round-trip.
test('Stage 16.4: neutral dots with distinct state styles, fixed dimensions, reduced motion', () => {
  const off = style('.tf-sc-status-dot{')
  assert.match(off, /width:7px;height:7px;padding:0;.*background:#686a6e;box-shadow:inset/)
  assert.match(style('[data-tf-indicator="context"][data-active="true"]'), /background:#f09555;box-shadow:0 0 4px 1px rgba\(240,149,85,\.30\)/)
  assert.match(style('[data-tf-indicator="smart"][data-active="true"]'), /background:#65bbec;box-shadow:0 0 4px 1px rgba\(101,187,236,\.30\)/)
  assert.equal(css.split('\n').filter(line => line.includes('.tf-sc-status-dot') && line.includes('data-active="true"')).length, 2)
  assert.equal(css.split('\n').filter(line => /^\s*'\.tf-sc-status-dot.*\{/.test(line)).length, 3)
  assert.deepEqual(glow(style('[data-tf-indicator="context"][data-active="true"]')), [0, 0, 4, 1])
  assert.deepEqual(glow(style('[data-tf-indicator="smart"][data-active="true"]')), [0, 0, 4, 1])
  const rgb = line => line.match(/background:#([0-9a-f]{6})/)[1].match(/../g).map(hex => parseInt(hex, 16))
  const context = rgb(style('[data-tf-indicator="context"][data-active="true"]'))
  const smart = rgb(style('[data-tf-indicator="smart"][data-active="true"]'))
  assert.ok(context[0] > context[2] && smart[2] > smart[0])
  assert.notDeepEqual(context, rgb(off))
  assert.match(client, /@media \(prefers-reduced-motion:reduce\)\{\.tf-sc-status-dot\{transition:none;\}\}/)
})

test('Stage 16.4: two points are always inserted before label; trigger geometry is unchanged', () => {
  assert.match(style('.tf-sc-trigger{'), /display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;.*white-space:nowrap;/)
  assert.ok(!style('.tf-sc-trigger{').includes('[data-'))
  assert.match(menu, /const contextEnabled = settings\?\.smartContextEnabled === true/)
  assert.match(menu, /const smartEnabled = settings\?\.smartMode === true/)
  assert.equal((menu.match(/renderIndicator\('context', contextEnabled\)/g) ?? []).length, 1) // one fixed call in the trigger
  assert.equal((menu.match(/renderIndicator\('smart', smartEnabled\)/g) ?? []).length, 1)
  const trigger = menu.slice(menu.indexOf("h('button', { type: 'button', className: 'tf-sc-trigger'"), menu.indexOf('open ? (Portal', menu.indexOf("h('button', { type: 'button', className: 'tf-sc-trigger'")))
  assert.ok(trigger.includes("}, renderIndicator('context', contextEnabled), renderIndicator('smart', smartEnabled), t('smartModesMenu'),"))
  assert.ok(trigger.includes("h('span', { className: 'tf-sc-trigger-chevron'"))
  assert.ok(style('.tf-sc-status-dot{').includes('flex:none;'))
  assert.doesNotMatch(trigger, /(?:contextEnabled|smartEnabled)\s*\?.*renderIndicator/)
})

test('Stage 16.4: menu renders in loading/error state before settings arrive', () => {
  assert.match(menu, /const settings = data\?\.settings \?\? null/)
  assert.ok(menu.includes('const smartProfile = settings?.smartModeProfile || ' + "'auto'"))
  assert.ok(!menu.includes('smartContextProfile'))
  assert.doesNotMatch(menu, /settings\.smartModeProfile\s*\|\|/)
  assert.ok(menu.includes('const hasSettings = settings !== null && typeof settings === ' + "'object'"))
  assert.ok(menu.includes('if (busy || !hasSettings) return'))
  assert.ok(menu.includes("'aria-label': t('smartModesMenu'), 'data-tf-smart-context-trigger'"))
})

test('Stage 16.4: indicators are shown only in the trigger and primary menu', () => {
  const rows = [...menu.matchAll(/renderModeRow\(\s*'(\w+)',\s*(\w+),/g)]
  assert.equal(rows.length, 2)
  for (const mode of ['context', 'smart']) {
    const flag = mode === 'context' ? 'contextEnabled' : 'smartEnabled'
    const own = rows.filter(row => row[1] === mode)
    assert.deepEqual(own.map(row => row[2]), [flag])
  }
  assert.ok(menu.includes('renderIndicator(mode, active)') && menu.includes("'data-tf-indicator': mode, 'data-active': active ? 'true' : 'false'"))
  assert.ok(menu.includes("'data-tf-smart-open-context': ''") && menu.includes("'data-tf-smart-open-mode': ''"))
  assert.ok(menu.includes("'data-tf-smart-mode-power-open': ''") && menu.includes("'data-tf-smart-mode-policy-open': ''"))
  assert.ok(menu.includes("'data-tf-indicator-status': mode"))
  const group = menu.slice(menu.indexOf('const groupView ='), menu.indexOf('const powerAttr ='))
  assert.ok(group.includes('renderGroupItem(') && !group.includes('renderModeRow('))
  const helper = menu.slice(menu.indexOf('const renderGroupItem ='), menu.indexOf('const renderModeRow ='))
  assert.ok(!helper.includes('renderIndicator'))
})

test('Stage 16.4: power and policy actions are separate and expose backend failure', () => {
  assert.ok(menu.includes('client.saveSettings({ smartContextEnabled: enable === true })'))
  assert.ok(menu.includes('client.saveSettings({ smartModeProfile: profile })'))
  assert.ok(!menu.includes('smartContextProfile'))
  assert.ok(menu.includes('client.saveSettings({ smartMode: false })'))
  assert.ok(menu.includes('? await client.applySmartMode()'))
  assert.ok(menu.includes(': await client.saveSettings({ smartMode: false })'))
  assert.ok(!menu.includes('smartModeProfile: profile, adaptiveControllerEnabled: true'))
  assert.ok(!menu.includes('smartContextEnabled: profile !=='))
  const power = menu.slice(menu.indexOf('const smartPowerOptions ='), menu.indexOf('const smartOptions ='))
  assert.ok(power.includes("value: 'on'") && power.includes("value: 'off'"))
  assert.ok(!power.includes('max-savings') && !power.includes('economy'))
  const smartPolicies = menu.slice(menu.indexOf('const smartProfileLabels ='), menu.indexOf('const go = '))
  assert.ok(!smartPolicies.includes("off: 'smartModeOff'"))
  assert.ok(menu.includes('if (!result.ok)') || menu.includes('if (!result?.ok)'))
  assert.ok(menu.includes("setError(t('smartContextToggleFailed',"))
  assert.ok(menu.includes("setError(t('smartModeEnableError',"))
  assert.ok(menu.includes('if (busy || !hasSettings) return'))
  assert.ok(!menu.includes('setContextEnabled(') && !menu.includes('setSmartEnabled('))
})

test('Stage 16.4: persisted settings and handler contract are wired, not reconstructed', () => {
  const settings = client.slice(client.indexOf('      async saveSettings('), client.indexOf('      async applySmartMode('))
  assert.ok(settings.includes('this.ctx.remote.tokenForecast.saveSettings({ settings })'))
  assert.ok(settings.includes('await this.refreshAllAfterMutation()'))
  assert.ok(!settings.includes('smartMode: false') && !settings.includes('smartContextEnabled: false'))
  assert.ok(menu.includes('const settings = data?.settings ?? null'))
  assert.ok(menu.includes('const hasSettings = settings !== null && typeof settings === \'object\''))
  assert.ok(menu.includes('disabled: busy || data === null'))
})

test('settings edits send patches and mark numbers only after success', () => {
  const card = client.slice(client.indexOf('function SettingsCard('), client.indexOf('function BalanceCard('))
  assert.ok(card.includes('const result = await client.saveSettings(patch)'))
  assert.ok(card.includes('if (savingRef.current) return'))
  assert.ok(!card.includes('setDraft(next)'))
  assert.ok(card.includes('const result = await client.saveSettings(patch)') && card.indexOf('if (!result.ok)') < card.indexOf('setDraft(previous =>'))
})
