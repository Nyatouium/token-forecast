/**
 * Deterministic "new chat with memory" handoff.
 *
 * This module never calls an LLM. It carries the latest DSH compaction summary
 * (or, when none exists, the latest assistant answer), the original user
 * prompt verbatim, file paths mentioned by the chat/tools, and every still
 * active subagent task before the caller interrupts those subagents.
 */
import { extractText } from './forecast.js'

export const HANDOFF_MAX_SUMMARY_CHARS = 16000
export const HANDOFF_MAX_TASK_CHARS = 2400
export const HANDOFF_MAX_PATHS = 80

/** Index after the last inherited fork prefix, or 0 for an ordinary chat. */
function activeStartIndex(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'session/end-seed' && event.data?.inherited === true) return index + 1
  }
  return 0
}

function clip(text, max, note = '…') {
  const value = String(text ?? '')
  if (value.length <= max) return value
  return value.slice(0, Math.max(0, max - note.length)).trimEnd() + note
}

/** Latest durable compaction summary that DSH itself produced for this chat. */
export function latestCompactionSummary(events) {
  const list = Array.isArray(events) ? events : []
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const event = list[index]
    if (event?.type !== 'compaction/summary') continue
    const text = extractText(event.data?.summary).trim()
    if (text.length === 0) continue
    return {
      text: clip(text, HANDOFF_MAX_SUMMARY_CHARS, '\n… (сводка сокращена для переноса)'),
      seq: typeof event.seq === 'number' ? event.seq : null,
      compactionId: typeof event.data?.compactionId === 'string' ? event.data.compactionId : null,
      truncated: text.length > HANDOFF_MAX_SUMMARY_CHARS,
    }
  }
  return null
}

/** Last ordinary user prompt, verbatim, including one still waiting in the inbox. */
export function latestHumanPrompt(events) {
  const list = Array.isArray(events) ? events : []
  const start = activeStartIndex(list)
  for (let index = list.length - 1; index >= start; index -= 1) {
    const event = list[index]
    if (event?.type === 'user/message' && event.data?.source?.kind === 'user') {
      const text = extractText(event.data?.content)
      if (text.trim().length > 0) return { text, seq: event.seq ?? null, pending: false }
    }
    if (event?.type === 'agent/inbox/spliced' && Array.isArray(event.data?.inserted)) {
      for (let inner = event.data.inserted.length - 1; inner >= 0; inner -= 1) {
        const message = event.data.inserted[inner]
        if (message?.role !== 'user' || message?.source?.kind !== 'user') continue
        const text = extractText(message.content)
        if (text.trim().length > 0) return { text, seq: event.seq ?? null, pending: true }
      }
    }
  }
  return null
}

/** Last non-empty assistant text; used only when DSH has no compaction summary. */
export function latestAssistantText(events) {
  const list = Array.isArray(events) ? events : []
  const start = activeStartIndex(list)
  for (let index = list.length - 1; index >= start; index -= 1) {
    const event = list[index]
    if (event?.type !== 'assistant/message') continue
    const text = extractText(event.data?.message?.content).trim()
    if (text.length === 0) continue
    return {
      text: clip(text, HANDOFF_MAX_SUMMARY_CHARS, '\n… (ответ сокращён для переноса)'),
      seq: typeof event.seq === 'number' ? event.seq : null,
      truncated: text.length > HANDOFF_MAX_SUMMARY_CHARS,
    }
  }
  return null
}

function cleanPath(raw) {
  let value = String(raw ?? '').trim()
  if (value.length < 2 || value.length > 1024) return null
  if (/[\r\n\t]/.test(value)) return null
  if (/^https?:\/\//i.test(value) || /^mailto:/i.test(value)) return null
  value = value.replace(/^@(?=[A-Za-z]:[\\/]|\/)/, '')
  value = value.replace(/^[("'`<\[]+/, '').replace(/[)"'`>\]]+$/, '')
  value = value.replace(/[.,;:]+$/, '')
  if (value.length === 0) return null
  if (/^[A-Za-z]:[\\/]/.test(value)) {
    if (!/[\\/][^\\/]+/.test(value.slice(2))) return null
    return value
  }
  if (/^\\\\[^\\/\s]+[\\/][^\\/\s]+/.test(value)) return value
  if (value.startsWith('/')) {
    // A real absolute file path has a file component; keep directories only
    // when they came from a structured path field.
    if (!/^\/[^\s/]+\/[^\s]+/.test(value)) return null
    return value
  }
  if (/(?:^|[\\/])[\w.@-]+/.test(value) && /[\\/]/.test(value)) return value
  if (/^[\w.@-]+\.[A-Za-z][A-Za-z0-9]{0,9}$/.test(value)) return value
  return null
}

function addPath(map, raw, source = 'text') {
  const value = cleanPath(raw)
  if (value === null) return
  const key = value.toLowerCase().replace(/\//g, '\\')
  if (map.has(key)) return
  map.set(key, { path: value, source })
}

function looksLikePath(value) {
  const text = String(value ?? '').trim()
  if (text.length === 0 || text.length > 1024 || /[\r\n]/.test(text)) return false
  if (/^https?:\/\//i.test(text)) return false
  return /[\\/]/.test(text) || /^[\w.@-]+\.[A-Za-z][A-Za-z0-9]{0,9}$/.test(text)
}

function collectPathsFromText(text, map, source) {
  const value = String(text ?? '')
  if (value.length === 0) return
  const windows = value.match(/[A-Za-z]:[\\/][^\s"'<>|?*`]+/g) ?? []
  for (const match of windows) addPath(map, match, source)
  const unc = value.match(/\\\\[^\s"'<>|?*`]+[\\/][^\s"'<>|?*`]+/g) ?? []
  for (const match of unc) addPath(map, match, source)
  const unix = value.match(/(?<![\w:/])\/(?:[^\s"'<>|?*`/]+\/)+[^\s"'<>|?*`/]+/g) ?? []
  for (const match of unix) addPath(map, match, source)
  const quoted = value.match(/(?:^|[\s(])["']([^"'\r\n]{2,500})["']/g) ?? []
  for (const match of quoted) {
    const inner = match.replace(/^[\s(]+/, '').slice(1, -1)
    if (/^[A-Za-z]:[\\/]/.test(inner) || /^\\\\/.test(inner)) addPath(map, inner, source)
  }
  const relative = value.match(/(?<![\w/\\:])((?:[\w.@-]+[\\/])+[\w.@-]+\.[A-Za-z][A-Za-z0-9]{0,9})(?![\w/])/g) ?? []
  for (const match of relative) addPath(map, match, source)
  const bareFiles = value.match(/(?<![\w/\\:@.-])([\w.@-]+\.[A-Za-z][A-Za-z0-9]{1,9})(?![\w/])/g) ?? []
  for (const match of bareFiles) addPath(map, match, source)
  const fenced = value.match(/`([^`\r\n]{1,300})`/g) ?? []
  for (const match of fenced) {
    const inner = match.slice(1, -1).trim()
    if (!/\s/.test(inner) && looksLikePath(inner)) addPath(map, inner, source)
  }
}

const PATH_KEY = /(?:^|_)(?:path|paths|file|files|filename|filepath|cwd|dir|directory|workdir|target|destination|source|output|inputs?|root)(?:$|_)/i

function collectPathsFromValue(value, map, source, key = '', depth = 0) {
  if (depth > 8 || value === null || value === undefined) return
  if (typeof value === 'string') {
    if (PATH_KEY.test(key) && looksLikePath(value)) addPath(map, value, source)
    collectPathsFromText(value, map, source)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectPathsFromValue(item, map, source, key, depth + 1)
    return
  }
  if (typeof value === 'object') {
    for (const [childKey, childValue] of Object.entries(value)) {
      collectPathsFromValue(childValue, map, source, childKey, depth + 1)
    }
  }
}

/**
 * Collect file and directory paths from the summary, user messages and tool
 * arguments, newest first, with the working directory first.
 */
export function extractPaths(events, options = {}) {
  const list = Array.isArray(events) ? events : []
  const map = new Map()
  if (typeof options.cwd === 'string' && options.cwd.trim().length > 0) addPath(map, options.cwd.trim(), 'workdir')
  const summary = options.summaryText ?? ''
  if (summary) collectPathsFromText(summary, map, 'summary')
  const currentPrompt = options.promptText ?? ''
  if (currentPrompt) collectPathsFromText(currentPrompt, map, 'prompt')
  // File references may come from an inherited fork prefix as well; paths from
  // the current summary and prompt were added first, so recency wins on limit.
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const event = list[index]
    if (event?.type === 'user/message' && event.data?.source?.kind === 'user') {
      collectPathsFromText(extractText(event.data?.content), map, 'history')
    }
    if (event?.type === 'tool/call') {
      const raw = event.data?.arguments
      const name = typeof event.data?.name === 'string' ? event.data.name : 'tool'
      if (typeof raw === 'string') {
        let parsed
        try { parsed = JSON.parse(raw) } catch { parsed = null }
        if (parsed !== null && typeof parsed === 'object') collectPathsFromValue(parsed, map, 'tool:' + name)
        else collectPathsFromText(raw.replace(/\\\\/g, '\\'), map, 'tool:' + name)
      } else if (raw !== null && typeof raw === 'object') {
        collectPathsFromValue(raw, map, 'tool:' + name)
      }
    }
  }
  return [...map.values()].slice(0, HANDOFF_MAX_PATHS)
}

/**
 * Build the active-task section. Active children are always listed, even when
 * no task text can be recovered, so their identity is never silently dropped.
 */
export function buildUnfinishedTasks(input = {}) {
  const tasks = []
  const seen = new Set()
  if (input.rootRunning === true) {
    const id = typeof input.sessionId === 'string' ? input.sessionId : 'root'
    seen.add(id)
    tasks.push({
      id,
      name: 'Текущий чат',
      path: 'текущий чат',
      task: clip(input.rootPrompt ?? '', HANDOFF_MAX_TASK_CHARS, '… (запрос сокращён только в списке задач)'),
      root: true,
      active: true,
    })
  }
  for (const child of Array.isArray(input.children) ? input.children : []) {
    if (child === null || typeof child !== 'object' || typeof child.id !== 'string' || child.id.length === 0) continue
    if (seen.has(child.id)) continue
    seen.add(child.id)
    const text = String(child.task ?? '').trim()
    tasks.push({
      id: child.id,
      name: typeof child.name === 'string' && child.name.length > 0 ? child.name : child.id,
      path: typeof child.path === 'string' && child.path.length > 0 ? child.path : (child.name ?? child.id),
      task: text.length > 0
        ? clip(text, HANDOFF_MAX_TASK_CHARS, '… (задача сокращена только в списке задач)')
        : 'Текст задачи не найден в журнале; сохранён идентификатор чата субагента.',
      root: false,
      active: true,
      taskMissing: text.length === 0,
      uninterruptible: child.uninterruptible === true,
    })
  }
  return tasks
}

/** Whether every active child is explicitly represented in the handoff tasks. */
export function includesActiveChildren(tasks, activeChildren) {
  const ids = new Set((Array.isArray(tasks) ? tasks : []).filter(task => task?.root !== true).map(task => task.id))
  for (const child of Array.isArray(activeChildren) ? activeChildren : []) {
    if (child && typeof child.id === 'string' && child.id.length > 0 && !ids.has(child.id)) return false
  }
  return true
}

/** Render the deterministic first message for the new chat. */
export function buildHandoffPrompt(model = {}) {
  const lines = ['# Перенос контекста из предыдущего чата']
  const summary = model.summary ?? null
  const lastAssistant = model.lastAssistant ?? null
  if (summary !== null && typeof summary.text === 'string' && summary.text.trim().length > 0) {
    lines.push('', '## Краткая сводка DSH compaction', '', summary.text.trim())
  } else if (lastAssistant !== null && typeof lastAssistant.text === 'string' && lastAssistant.text.trim().length > 0) {
    lines.push('', '## Последний ответ ассистента', '', 'Готовая сводка DSH compaction не найдена; новый LLM-запрос для суммирования не выполнялся.', '', lastAssistant.text.trim())
  } else {
    lines.push('', '## Краткая сводка', '', 'Готовая сводка DSH compaction не найдена; история не содержит текста ответа ассистента.')
  }

  const tasks = Array.isArray(model.unfinished) ? model.unfinished : []
  lines.push('', '## Незавершённые задачи и активные субагенты')
  if (tasks.length === 0) {
    lines.push('', '- Активных задач на момент переноса нет.')
  } else {
    lines.push('')
    for (const task of tasks) {
      const label = task.root === true ? task.name : `Субагент ${task.name} (${task.id})`
      const external = task.uninterruptible === true ? ' [внешний субагент: автоматическая остановка не гарантируется]' : ''
      lines.push(`- ${label}: ${String(task.task ?? '').trim() || 'текст задачи не найден'}${external}`)
    }
  }

  const paths = Array.isArray(model.paths) ? model.paths : []
  lines.push('', '## Файлы и пути')
  if (paths.length === 0) lines.push('', '- Пути к файлам не найдены.')
  else {
    lines.push('')
    for (const item of paths) lines.push(`- \`${typeof item === 'string' ? item : item.path}\``)
  }

  const prompt = typeof model.prompt === 'string' ? model.prompt : ''
  lines.push('', '## Исходный запрос пользователя (перенесён без изменений)', '', prompt)
  return lines.join('\n')
}

/** Assemble the preview object shown in the confirmation dialog. */
export function buildHandoffPreview(input = {}) {
  const events = Array.isArray(input.events) ? input.events : []
  const prompt = typeof input.prompt === 'string' ? input.prompt : (latestHumanPrompt(events)?.text ?? '')
  const summary = latestCompactionSummary(events)
  const lastAssistant = latestAssistantText(events)
  const paths = extractPaths(events, { cwd: input.cwd, summaryText: summary?.text ?? '', promptText: prompt })
  const unfinished = buildUnfinishedTasks({
    sessionId: input.sessionId,
    rootRunning: input.rootRunning === true,
    rootPrompt: prompt,
    children: input.activeChildren,
  })
  const memorySource = summary !== null ? 'compaction' : (lastAssistant !== null ? 'assistant' : 'none')
  const warnings = []
  if (summary === null) warnings.push('no-compaction-summary')
  if (unfinished.some(task => task.taskMissing === true)) warnings.push('missing-subagent-task-text')
  const uninterruptibleCount = unfinished.filter(task => task.uninterruptible === true).length
  if (uninterruptibleCount > 0) warnings.push('uninterruptible-subagents')
  if (paths.length === 0) warnings.push('no-file-paths')
  const dialogModel = {
    summary,
    lastAssistant,
    unfinished,
    paths,
    prompt,
    memorySource,
  }
  return {
    ok: true,
    sessionId: input.sessionId ?? null,
    prompt,
    promptSource: prompt.trim().length > 0 ? 'last-user-message' : 'none',
    memorySource,
    summary: summary === null ? null : { text: summary.text, seq: summary.seq, truncated: summary.truncated },
    lastAssistant: lastAssistant === null ? null : { text: lastAssistant.text, seq: lastAssistant.seq, truncated: lastAssistant.truncated },
    paths,
    unfinished,
    activeChildren: Array.isArray(input.activeChildren) ? input.activeChildren : [],
    activeCount: (Array.isArray(input.activeChildren) ? input.activeChildren.length : 0) + (input.rootRunning === true ? 1 : 0),
    uninterruptibleCount,
    warnings,
    promptPreview: buildHandoffPrompt(dialogModel),
    cwd: typeof input.cwd === 'string' ? input.cwd : null,
  }
}
