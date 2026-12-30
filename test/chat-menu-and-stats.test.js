import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

test('chat smart modes menu keeps SecContext on/off and SmartECO profile choices', () => {
  assert.match(client, /data-tf-smart-modes-trigger/)
  assert.match(client, /data-tf-smart-menu-view': 'home'/)
  assert.match(client, /data-tf-smart-menu-view': 'smart'/)
  assert.match(client, /data-tf-smart-open-context/)
  assert.match(client, /data-tf-smart-open-mode/)
  assert.match(client, /data-tf-smart-back/)
  assert.match(client, /data-tf-smart-mode-power-open/)
  assert.match(client, /data-tf-smart-mode-policy-open/)
  assert.doesNotMatch(client, /const \[expanded, setExpanded\]/)
  assert.doesNotMatch(client, /renderGroup\('context'/)
  assert.match(client, /const top = Math\.max\(margin, rect\.top - Math\.min\(height, maxHeight\) - gap\)/)
  assert.match(client, /'maxHeight': position\.maxHeight|position\.maxHeight/)
  for (const profile of ['max-savings', 'balanced', 'quality']) {
    assert.ok(client.includes(`value: '${profile}'`), `missing menu profile ${profile}`)
  }
  assert.match(client, /saveSettings\(\{ smartContextEnabled: enable === true \}\)/)
  assert.match(client, /saveSettings\(\{ smartMode: false \}\)/)
  assert.match(client, /client\.applySmartMode\(\)/)
  assert.match(client, /saveSettings\(\{ smartModeProfile: profile \}\)/)
  assert.doesNotMatch(client, /saveSettings\(\{ smartContextProfile:/)
  assert.doesNotMatch(client, /smartContextProfile.*saveSettings|saveSettings.*smartContextProfile/)
  assert.doesNotMatch(client, /data-tf-smart-context-policy-open/)
})

test('A/B Benchmark is rendered only inside the Control statistics views', () => {
  const controlTab = client.slice(client.indexOf('function ControlTab('), client.indexOf('function ControlStatsPanel('))
  const statsPanel = client.slice(client.indexOf('function ControlStatsPanel('), client.indexOf('function riskLabel('))
  assert.equal((controlTab.match(/h\(BenchmarkCard/g) ?? []).length, 1)
  assert.equal((statsPanel.match(/h\(BenchmarkCard/g) ?? []).length, 1)
  assert.ok(controlTab.indexOf('h(BenchmarkCard') > controlTab.indexOf('statsOpen\n          ?'))
})


test('SMART Mode menu uses the requested product names in Russian and English UI strings', () => {
  assert.match(client, /smartModesMenu: ['\"]SMART Mode['\"]/ )
  assert.match(client, /smartContextGroup: ['\"]SecContext['\"]/ )
  assert.match(client, /smartModeGroup: ['\"]SmartECO['\"]/ )
  assert.match(client, /controlSmartTitle: ['\"]SmartECO['\"]/ )
  assert.match(client, /controlSmartContextTitle: ['\"]SecContext['\"]/ )
  assert.doesNotMatch(client, /smartModesMenu: ['\"]Умные режимы['\"]/ )
})
