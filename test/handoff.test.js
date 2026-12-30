import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  buildHandoffPreview,
  buildHandoffPrompt,
  buildUnfinishedTasks,
  extractPaths,
  includesActiveChildren,
  latestAssistantText,
  latestCompactionSummary,
  latestHumanPrompt,
} from '../handoff.js'

const prompt = 'Продолжай правку @D:\\3\\stage16.4\\client.js и проверь README.md. Не меняй смысл промта.'
const events = [
  { type: 'user/message', seq: 1, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Старый запрос' }] } },
  { type: 'compaction/summary', seq: 2, data: { compactionId: 'old', summary: [{ type: 'text', text: 'Старая сводка' }] } },
  { type: 'compaction/summary', seq: 3, data: { compactionId: 'new', summary: [{ type: 'text', text: 'Новая сводка DSH: правим плагин.' }] } },
  { type: 'user/message', seq: 4, data: { source: { kind: 'compaction-checkpoint' }, content: [{ type: 'text', text: 'Это checkpoint, а не запрос' }] } },
  { type: 'tool/call', seq: 5, data: { name: 'read', arguments: JSON.stringify({ file_path: 'D:\\3\\stage16.4\\index.js', nested: { cwd: 'C:\\work\\repo' } }) } },
  { type: 'assistant/message', seq: 6, data: { message: { content: [{ type: 'text', text: 'Последний ответ ассистента' }] } } },
  { type: 'user/message', seq: 7, data: { source: { kind: 'user' }, content: [{ type: 'text', text: prompt }] } },
  { type: 'session/end-seed', seq: 8, data: { inherited: true } },
  { type: 'user/message', seq: 9, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Запрос после форка' }] } },
]

test('handoff reads the latest DSH compaction summary and the exact last user prompt after a fork prefix', () => {
  const summary = latestCompactionSummary(events)
  assert.equal(summary.text, 'Новая сводка DSH: правим плагин.')
  assert.equal(summary.seq, 3)
  assert.equal(latestHumanPrompt(events).text, 'Запрос после форка')
  assert.equal(latestAssistantText(events), null)
  const beforeFork = events.slice(0, 7)
  assert.equal(latestHumanPrompt(beforeFork).text, prompt)
  assert.equal(latestAssistantText(beforeFork).text, 'Последний ответ ассистента')
})

test('handoff includes a prompt still waiting in the agent inbox and never invents text', () => {
  const pending = [
    { type: 'agent/inbox/spliced', seq: 2, data: { inserted: [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '  Ожидающий промт\nс пробелами  ' }] }] } },
  ]
  const found = latestHumanPrompt(pending)
  assert.equal(found.text, '  Ожидающий промт\nс пробелами  ')
  assert.equal(found.pending, true)
  assert.equal(latestHumanPrompt([]), null)
})

test('handoff extracts file paths from the summary, prompt and tool arguments without duplicates', () => {
  const paths = extractPaths(events, {
    cwd: 'D:\\3',
    summaryText: 'Изменены /workspace/src/app.ts и D:\\3\\stage16.4\\package.json.',
    promptText: prompt,
  }).map(item => item.path)
  assert.equal(paths[0], 'D:\\3')
  assert.ok(paths.includes('D:\\3\\stage16.4\\index.js'))
  assert.ok(paths.includes('C:\\work\\repo'))
  assert.ok(paths.includes('D:\\3\\stage16.4\\client.js'))
  assert.ok(paths.includes('README.md'))
  assert.ok(paths.includes('/workspace/src/app.ts'))
  assert.equal(new Set(paths.map(path => path.toLowerCase())).size, paths.length)
})

test('handoff preview carries every active subagent, even when its task text is missing, and preserves the prompt verbatim', () => {
  const beforeFork = events.slice(0, 7)
  const activeChildren = [
    { id: 'child-a', name: 'api', path: 'lead/api', task: 'Проверить DSH API', status: 'running' },
    { id: 'child-b', name: 'ui', path: 'lead/ui', task: '', status: 'running' },
  ]
  const preview = buildHandoffPreview({
    sessionId: 'session-root',
    events: beforeFork,
    cwd: 'D:\\3',
    rootRunning: true,
    activeChildren,
  })
  assert.equal(preview.ok, true)
  assert.equal(preview.memorySource, 'compaction')
  assert.equal(preview.prompt, prompt)
  assert.equal(preview.promptSource, 'last-user-message')
  assert.equal(preview.activeCount, 3)
  assert.ok(preview.unfinished.some(task => task.id === 'child-b' && task.taskMissing === true))
  assert.ok(preview.unfinished.some(task => task.id === 'session-root' && task.root === true))
  assert.ok(preview.warnings.includes('missing-subagent-task-text'))
  assert.ok(preview.promptPreview.includes(prompt))
  assert.ok(preview.promptPreview.includes('child-b'))
  assert.ok(preview.promptPreview.includes('Проверить DSH API'))
  assert.ok(preview.promptPreview.includes('README.md'))
  assert.equal(includesActiveChildren(preview.unfinished, activeChildren), true)
  assert.equal(includesActiveChildren(preview.unfinished, [...activeChildren, { id: 'child-c' }]), false)
})

test('external active children are reported as uninterruptible and are never silently dropped', () => {
  const preview = buildHandoffPreview({
    sessionId: 'session-root',
    events: events.slice(0, 7),
    cwd: 'D:\\3',
    activeChildren: [{ id: 'external-1', name: 'remote', task: '', uninterruptible: true }],
  })
  assert.equal(preview.uninterruptibleCount, 1)
  assert.ok(preview.warnings.includes('uninterruptible-subagents'))
  assert.ok(preview.promptPreview.includes('[внешний субагент: автоматическая остановка не гарантируется]'))
})

test('handoff prompt falls back to the last assistant text without making a new summary', () => {
  const withoutSummary = [events[0], events[5]]
  const preview = buildHandoffPreview({ sessionId: 's', events: withoutSummary, cwd: 'D:\\3' })
  assert.equal(preview.memorySource, 'assistant')
  assert.ok(preview.warnings.includes('no-compaction-summary'))
  assert.ok(preview.promptPreview.includes('## Последний ответ ассистента'))
  assert.ok(preview.promptPreview.includes('Последний ответ ассистента'))
  assert.ok(preview.promptPreview.includes('Старый запрос'))
  assert.ok(!preview.promptPreview.includes('Старая сводка'))
  const none = buildHandoffPrompt({ summary: null, lastAssistant: null, unfinished: [], paths: [], prompt: 'P' })
  assert.ok(none.includes('## Краткая сводка'))
  assert.ok(none.endsWith('P'))
})

test('handoff task list keeps root and child identities without inventing missing task text', () => {
  const tasks = buildUnfinishedTasks({
    sessionId: 'root',
    rootRunning: true,
    rootPrompt: 'Сделай шаг',
    children: [{ id: 'c1', name: 'worker', task: '' }],
  })
  assert.equal(tasks.length, 2)
  assert.equal(tasks[0].root, true)
  assert.equal(tasks[1].id, 'c1')
  assert.match(tasks[1].task, /не найден в журнале/)
})

test('handoff contract: verify task coverage before stopping, then use DSH create/prompt, and show both actions', () => {
  const index = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  const client = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const typert = readFileSync(new URL('../typert.host.js', import.meta.url), 'utf8')
  const handoff = index.slice(index.indexOf('  async handoffToNewChat(request)'), index.indexOf('  /**\n   * Explicit manual compaction'))
  const coverage = handoff.indexOf('includesActiveChildren(preview.unfinished, activeChildren)')
  const interrupt = handoff.indexOf('subagents.interrupt(childId')
  const cancelWait = handoff.indexOf('this.waitForHandoffStop(sessionId, runningChildren)')
  const create = handoff.indexOf('await controller.create(')
  const send = handoff.indexOf('await controller.prompt(')
  assert.ok(coverage >= 0 && interrupt > coverage && cancelWait > interrupt && create > cancelWait && send > create)
  assert.ok(!handoff.includes('adaptiveControllerEnabled'))
  assert.ok(handoff.includes("mode: 'queue'"))
  assert.ok(handoff.includes('content: [{ type: \'text\', text: preview.promptPreview }]'))
  assert.ok(!handoff.includes('compactNow(') && !handoff.includes('forceManualCompaction'))
  for (const id of ['data-tf-handoff-banner', 'data-tf-handoff-go', 'data-tf-handoff-compact', 'data-tf-handoff-confirm', 'data-tf-handoff-prompt', 'data-tf-smart-context-notice-close']) {
    assert.ok(client.includes(id), `missing client marker ${id}`)
  }
  assert.ok(client.includes("if (alert.kind === 'contextHigh') continue"))
  assert.ok(typert.includes("invocation('previewHandoff'") && typert.includes("invocation('handoffToNewChat'"))
  assert.ok(client.includes("method: 'previewHandoff'") && client.includes("method: 'handoffToNewChat'"))
})
