import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_SETTINGS, SETTINGS_VERSION, normalizeSettings, migrateLegacySettings, mergeSettingsPatch, publicSettings } from '../settings.js'
import { TYPERT } from '../typert.host.js'

test('v4 settings schema has adaptive optimizer profiles and opt-in controller', () => {
  assert.equal(SETTINGS_VERSION, 4)
  const settings = normalizeSettings({})
  assert.equal(settings.smartModeProfile, 'auto')
  assert.equal(settings.smartContextProfile, 'auto')
  assert.equal(settings.toolOutputMaxTokens, 4000)
  assert.equal(settings.adaptiveControllerEnabled, false)
  assert.equal(settings.notifySessionBudget, true)
  assert.equal(settings.notifyTurnBudget, true)
  assert.equal(settings.notifyLoop, true)
  assert.equal(settings.subagentsEnabled, true)
})

test('subagent group master switch is boolean, persisted and defaults on', () => {
  assert.equal(DEFAULT_SETTINGS.subagentsEnabled, true)
  assert.equal(normalizeSettings({ subagentsEnabled: false }).subagentsEnabled, false)
  assert.equal(normalizeSettings({}).subagentsEnabled, true)
  assert.equal(publicSettings(normalizeSettings({ subagentsEnabled: false })).subagentsEnabled, false)
  const descriptor = TYPERT.invocations.find(item => item.method === 'saveSettings')
  const schema = descriptor.parameters[0].codec.jsonSchema.properties.settings
  assert.equal(schema.properties.subagentsEnabled?.type, 'boolean')
  assert.deepEqual(descriptor.parameters[0].codec.create().parse({ settings: { subagentsEnabled: false } }), { settings: { subagentsEnabled: false } })
})

test('legacy warn enforcement values normalize; notifications own the warnings', () => {
  const legacy = normalizeSettings({ budgetMode: 'warn', loopPolicy: 'warn', subagentPeakPolicy: 'warn' })
  assert.equal(legacy.budgetMode, 'stop')
  assert.equal(legacy.loopPolicy, 'off')
  assert.equal(legacy.subagentPeakPolicy, 'allow')
  assert.equal(normalizeSettings({ ...DEFAULT_SETTINGS, budgetMode: 'off', loopPolicy: 'deny', subagentPeakPolicy: 'deny' }, false).budgetMode, 'off')
})

test('invalid adaptive profiles fall back safely', () => {
  const settings = normalizeSettings({ smartModeProfile: 'unknown', smartContextProfile: 'unknown', toolOutputMaxTokens: -1 })
  assert.equal(settings.smartModeProfile, DEFAULT_SETTINGS.smartModeProfile)
  assert.equal(settings.smartContextProfile, DEFAULT_SETTINGS.smartContextProfile)
  assert.equal(settings.toolOutputMaxTokens, DEFAULT_SETTINGS.toolOutputMaxTokens)
})

test('retired SecContext policy values normalize to automatic on/off operation', () => {
  for (const legacy of ['auto', 'economy', 'work', 'full', 'manual']) {
    assert.equal(normalizeSettings({ smartContextProfile: legacy }).smartContextProfile, 'auto')
  }
  assert.equal(normalizeSettings({ ...DEFAULT_SETTINGS, smartContextEnabled: true, smartContextProfile: 'full' }, false).smartContextProfile, 'auto')
})

test('legacy settings retain existing values and gain new defaults', () => {
  const settings = migrateLegacySettings({ smartMode: true, toolOutputMaxChars: 12000 }, normalizeSettings({ smartMode: true, toolOutputMaxChars: 12000 }))
  assert.equal(settings.smartMode, true)
  assert.equal(settings.toolOutputMaxChars, 12000)
  assert.equal(settings.smartModeProfile, 'auto')
})


test('settings patches preserve newly added boolean keys omitted by older chat snapshots', () => {
  const current = normalizeSettings({ adaptiveControllerEnabled: true, smartMode: true })
  const patched = mergeSettingsPatch(current, { smartModeProfile: 'quality' })
  assert.equal(patched.adaptiveControllerEnabled, true)
  assert.equal(patched.smartMode, true)
  assert.equal(patched.smartModeProfile, 'quality')
})

test('settings patches still reject invalid supplied boolean values', () => {
  const current = normalizeSettings({})
  assert.throws(() => mergeSettingsPatch(current, { adaptiveControllerEnabled: 'true' }), /settings\.adaptiveControllerEnabled must be a boolean/)
})

test('settings patch rejects non-object payloads', () => {
  assert.throws(() => mergeSettingsPatch(normalizeSettings({}), null), /settings must be an object/)
})

test('Typert settings boundary accepts full snapshots and validated partial patches', () => {
  const descriptor = TYPERT.invocations.find(item => item.method === 'saveSettings')
  const parse = descriptor.parameters[0].codec.create().parse
  const complete = publicSettings(normalizeSettings({ adaptiveControllerEnabled: true, smartModeProfile: 'manual' }))
  const schema = descriptor.parameters[0].codec.jsonSchema.properties.settings
  assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(complete).sort())
  assert.equal(schema.required, undefined)
  assert.deepEqual(parse({ settings: complete }), { settings: complete })
  assert.deepEqual(parse({ settings: { adaptiveControllerEnabled: false, smartModeProfile: 'balanced' } }), { settings: { adaptiveControllerEnabled: false, smartModeProfile: 'balanced' } })
  assert.deepEqual(parse({ settings: {} }), { settings: {} })
  assert.throws(() => parse({ settings: { adaptiveControllerEnabled: 'yes' } }), /adaptiveControllerEnabled must be a boolean/)
  assert.throws(() => parse({ settings: { unknownSetting: true } }), /unknown settings field/)
  assert.throws(() => parse({ settings: null }), /request\.settings must be an object/)
  const current = normalizeSettings({ adaptiveControllerEnabled: true, warnIncrease: false })
  const patched = mergeSettingsPatch(current, parse({ settings: { smartModeProfile: 'quality' } }).settings)
  assert.equal(patched.adaptiveControllerEnabled, true)
  assert.equal(patched.warnIncrease, false)
  assert.equal(patched.smartModeProfile, 'quality')
})
