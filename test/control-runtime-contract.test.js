import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const index = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const menu = client.slice(client.indexOf('    function SmartContextMenu('), client.indexOf('\n    /* ------------------------------- registration'))

test('output limits run without smart modes; profiles only narrow active modes', () => {
  assert.ok(!index.includes("if (settings.smartMode !== true && settings.smartContextEnabled !== true) return decision"))
  assert.ok(index.includes('const modePolicy = settings.smartMode === true || settings.smartContextEnabled === true'))
  assert.ok(index.includes('const profileTokens = policy.outputTokenBudget > 0 ? policy.outputTokenBudget : 0'))
  assert.ok(index.includes('settings.toolOutputMode !== \'trim\' || (!overChars && !overLines && !overTokens)'))
})

test('budget warning thresholds stay independent from enforcement and are gated by notification switches', () => {
  assert.ok(index.includes('alertVisible(settings.notifyTurnBudget)'))
  assert.ok(index.includes('alertVisible(settings.notifySessionBudget)'))
  assert.ok(index.includes('settings.turnWarnCny > 0 && turnCostCny >= settings.turnWarnCny'))
  assert.ok(index.includes('settings.sessionWarnCny > 0 && sessionCostCny >= settings.sessionWarnCny'))
})

test('core protection keeps a generous output floor without disabling SmartECO', () => {
  assert.ok(!index.includes("if (!core && settings.budgetMode === 'stop')"))
  assert.ok(!index.includes("if (!core && settings.loopPolicy === 'deny'"))
  assert.ok(!index.includes("if (!core && settings.subagentPeakPolicy === 'deny'"))
  assert.ok(!index.includes("policy.safetyLock === true || this.isCoreActive(sessionId)"))
  assert.ok(index.includes("if (policy.safetyLock === true || settings.toolOutputMode !== 'trim'"))
  assert.ok(index.includes("if (settings.budgetMode === 'stop')"))
  // Core mode still trims, but not below the quality-preset output floor.
  assert.ok(index.includes('Math.max(effectiveMaxChars, CORE_OUTPUT_FLOOR_CHARS)'))
  assert.ok(index.includes('Math.max(effectiveMaxTokens, CORE_OUTPUT_FLOOR_TOKENS)'))
  assert.ok(index.includes('Math.max(settings.toolOutputMaxLines, CORE_OUTPUT_FLOOR_LINES)'))
  assert.ok(index.includes('selectToolExcerpt(fullText, charLimit, exec?.name ?? \'tool\', effectiveMaxTokens)'))
  const optimizer = readFileSync(new URL('../optimizer.js', import.meta.url), 'utf8')
  assert.ok(optimizer.includes('CORE_OUTPUT_FLOOR_CHARS = 24000'))
  assert.ok(optimizer.includes('CORE_OUTPUT_FLOOR_LINES = 600'))
  assert.ok(optimizer.includes('CORE_OUTPUT_FLOOR_TOKENS = 6000'))
  // core mode is still reported to the UI and still protects SecContext reasoning effort,
  // but auto-compaction and pre-step budget stops no longer stop early on it.
  assert.ok(index.includes('coreMode: this.isCoreActive(sessionId)'))
  assert.ok(index.includes("if (this.isCoreActive(sessionId)) return { ok: false, error: 'smart-context-core' }"))
})

test('host applies presets on transitions and pins manual edits until SmartECO is re-enabled', () => {
  assert.ok(index.includes('applyPolicyPresets(candidate, {'))
  assert.ok(!index.includes('is controlled by the SmartECO policy; select manual first'))
  assert.ok(!index.includes('is controlled by the active automatic policy; select manual first'))
  assert.ok(index.includes("if (candidate.smartModeProfile === 'manual' && candidate.adaptiveControllerEnabled === true)"))
  assert.ok(index.includes('smartModeProfile !== \'manual\''))
  assert.ok(index.includes('const smartAutoApply = smartEnabledNow && candidate.smartModeProfile !== \'manual\''))
  assert.ok(index.includes('const manualOverrides = trackSmartManualOverrides(previousOverrides, {'))
  assert.ok(index.includes('manualOverrides,'))
  assert.ok(index.includes("!manualOverrides.includes('subagentPeakPolicy')"))
  assert.ok(index.includes("fields: normalizeSmartManualOverrides(this.smartManualOverrides)"))
  assert.ok(index.includes("if (this.settings.subagentsEnabled === false)"))
  assert.ok(!index.includes('contextAutoApply') && !index.includes('applyContext'))
  const policyModule = readFileSync(new URL('../mode-policies.js', import.meta.url), 'utf8')
  assert.ok(!policyModule.includes('buildContextPolicyPreset') && !policyModule.includes('CONTEXT_PRESETS'))
  assert.ok(policyModule.includes('SecContext is a separate on/off feature and has no policy presets'))
})

test('client keeps automatic policy numbers and thresholds editable while SmartECO is enabled', () => {
  assert.ok(!client.includes('const numberLocked = key =>'))
  assert.ok(!client.includes('disabled: numberLocked(key)'))
  assert.ok(!client.includes('const thresholdLocked = stored.smartMode === true && stored.smartModeProfile !== \'manual\''))
  assert.ok(!client.includes("data-tf-policy-numbers-locked"))
  assert.ok(!client.includes('contextManaged'))
  assert.ok(!client.includes('smartContextProfile'))
  assert.ok(client.includes("disabled: toggleBusy || !enabled || sc.coreMode === true"))
  assert.ok(client.includes("disabled: toggleBusy || !enabled,"))
  const contextCard = client.slice(client.indexOf('    function ContextCard('), client.indexOf('    function SmartModeCard('))
  assert.ok(!contextCard.includes("if (settings.smartMode === true && settings.smartModeProfile !== 'manual') return"))
  assert.ok(!contextCard.includes('disabled: autoBusy || (settings.smartMode === true'))
  assert.ok(contextCard.includes("id: idPrefix + '-auto-compact'"))
  assert.ok(contextCard.includes('disabled: autoBusy,'))
})

test('automatic SmartECO policies carry presets while UI keeps controls editable and Host pins edits', () => {
  assert.ok(!client.includes('const controlLocked = smartManaged'))
  assert.ok(!client.includes('disabled: controlLocked'))
  assert.ok(!index.includes('SMART_CONTROL_FIELDS.find(key => candidate[key] !== previous[key]'))
  const policyModule = readFileSync(new URL('../mode-policies.js', import.meta.url), 'utf8')
  for (const field of ['handoffLauncher', 'heavyCommandPatterns', 'checksCommandPatterns', 'tokenLimitsEnabled', 'readRequireRange', 'handoffHeavyRun', 'handoffChecks']) {
    assert.ok(policyModule.includes(field), `policy module includes ${field}`)
  }
  assert.ok(policyModule.includes('trackSmartManualOverrides'))
  const controlCard = client.slice(client.indexOf('function ControlSettingsCard('), client.indexOf('function BenchmarkCard('))
  assert.ok(controlCard.includes("id: 'tf-ctl-subagents-enabled'"))
  assert.ok(controlCard.includes('disabled: subagentsOff'))
  assert.ok(controlCard.includes('const result = await client.saveSettings(patch)'))
})

test('enabling SmartECO turns on dynamic thresholds but never turns on the adaptive controller', () => {
  const applySource = index.slice(index.indexOf('  async applySmartMode()'), index.indexOf('  /* --------------------- dynamic SmartECO thresholds'))
  assert.ok(applySource.includes('dynamicProfile: true'))
  assert.ok(!applySource.includes('adaptiveControllerEnabled: true'))
  assert.ok(!applySource.includes('adaptiveControllerEnabled:'))
  assert.ok(client.includes("id: 'tf-dynamic-profile'"))
  assert.ok(client.includes("disabled: busy,\n          onChange: value => { void client.saveSettings({ dynamicProfile: value }) }"))
})

test('SmartECO presets and the Host guard forbid subagents at peak; handoff buttons use a readable on-color foreground', () => {
  const handoffCss = client.slice(client.indexOf('.tf-handoff-banner{'), client.indexOf('@media (prefers-reduced-motion:reduce){.tf-btn.tf-handoff-primary'))
  assert.ok(handoffCss.includes("background:var(--dsw-alias-button-info-fill);color:var(--dsw-alias-label-on-color)"))
  assert.ok(!handoffCss.includes('--dsw-alias-label-primary-foreground'))
  assert.ok(client.includes("background:var(--dsw-alias-button-info-fill);color:var(--dsw-alias-label-on-color);font-weight:700"))
  assert.ok(client.includes('.tf-handoff-modal .tf-btn.tf-handoff-secondary{border-color:var(--dsw-alias-button-info-fill);background:var(--dsw-alias-button-info-fill);color:var(--dsw-alias-label-on-color)'))
  assert.ok(index.includes("candidate.smartMode === true && candidate.smartModeProfile !== 'manual'"))
  assert.ok(index.includes("next = { ...next, subagentPeakPolicy: 'deny' }"))
  assert.ok(index.includes("settings: { ...saved.settings, subagentPeakPolicy: 'deny' }"))
})

test('group subviews contain only navigation rows and options, not a repeated group heading', () => {
  assert.ok(!menu.includes('tf-sc-view-title'))
  assert.ok(menu.includes("t('smartBack')"))
  const group = menu.slice(menu.indexOf('const groupView ='), menu.indexOf('const powerAttr ='))
  assert.ok(group.includes("t('smartPowerLabel')") && group.includes("t('smartPolicyMenuLabel')"))
  assert.ok(!group.includes("t('smartContextGroup')") && !group.includes("t('smartModeGroup')"))
  const leaf = menu.slice(menu.indexOf('const leafView ='), menu.indexOf('const panelView ='))
  assert.ok(!leaf.includes("t('smartPowerLabel')") && !leaf.includes("t('smartPolicyMenuLabel')"))
  assert.ok(!client.includes('data-tf-smart-context-policy-open'))
  assert.ok(!client.includes('saveContextPolicy'))
  assert.ok(menu.includes("go('context-power')"))
})

test('manual compaction keeps the reference fallback and does not lose a queued idle retry', () => {
  assert.ok(index.includes('await compaction.compactNow(agent, AbortSignal.timeout(180000))'))
  assert.ok(index.includes('async forceManualCompaction(agent, compaction, signal)'))
  assert.ok(index.includes('await agent.runMaintenance(async (agentSignal) =>'))
  assert.ok(index.includes('return await compaction.compactRange(range.start, range.end, agent, options, operationSignal)'))
  assert.ok(index.includes('const budgets = compaction.routedBudgets(agent.session)'))
  assert.ok(index.includes("phase: 'scheduled-idle-busy'"))
  assert.ok(index.includes('this.scheduleManualCompactionRetry(agent, retryAttempt + 1)'))
  assert.ok(index.includes('if (attempt > 5)'))
  assert.ok(index.includes("this.manualCompactionRetries.delete(sessionId)"))
})
