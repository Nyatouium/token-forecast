/**
 * DeepSeek API tariffs in CNY per one million tokens and the official peak /
 * off-peak schedule, used to price already-billed attempts and to forecast the
 * next ones. Source: https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
 * (retrieved 2026-12-27). Prices may change; this table is the single place to
 * update them.
 */

import { upcomingHolidayRanges } from './holidays.js'

export const DEFAULT_MODEL_ID = 'deepseek-flash'

/** Rates are CNY per 1,000,000 tokens. */
export const MODEL_TARIFFS = Object.freeze({
  'deepseek-flash': Object.freeze({
    name: 'DeepSeek-V4.1-Flash',
    offPeak: Object.freeze({ cacheHit: 0.02, cacheMiss: 1, output: 4 }),
    peak: Object.freeze({ cacheHit: 0.04, cacheMiss: 2, output: 8 }),
  }),
  'deepseek-v4-pro': Object.freeze({
    name: 'DeepSeek-V4-Pro',
    offPeak: Object.freeze({ cacheHit: 0.15, cacheMiss: 4.5, output: 13.5 }),
    peak: Object.freeze({ cacheHit: 0.30, cacheMiss: 9, output: 27 }),
  }),
})

/** Map provider model aliases onto the model ids billed by the official price table. */
export function normalizeModelId(modelId) {
  const id = typeof modelId === 'string' ? modelId.trim().toLowerCase() : ''
  if (id === 'deepseek-v4-pro' || id.startsWith('deepseek-v4-pro')) return 'deepseek-v4-pro'
  if (id === 'deepseek-flash' || id.startsWith('deepseek-flash') || id.startsWith('deepseek-v4-flash') || /^deepseek-v4(?:\.1)?-flash(?:-|$)/.test(id) || id === 'deepseek-chat' || id === 'deepseek-reasoner') return 'deepseek-flash'
  return DEFAULT_MODEL_ID
}

export const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000
export const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000
const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
/** Beijing start/end hours of the two weekday peak windows. */
const PEAK_WINDOWS_BEIJING = Object.freeze([
  Object.freeze({ startHour: 9, endHour: 12 }),
  Object.freeze({ startHour: 14, endHour: 18 }),
])
/**
 * Fixed weekday off-peak windows in each zone's own wall-clock time.
 * Weekends and Chinese public holidays are off-peak all day, so these apply
 * only to ordinary working days (Monday-Friday, not a Chinese holiday).
 */
export const OFFPEAK_LOCAL_WINDOWS = Object.freeze({
  beijing: Object.freeze([
    Object.freeze({ from: '00:00', to: '09:00' }),
    Object.freeze({ from: '12:00', to: '14:00' }),
    Object.freeze({ from: '18:00', to: '24:00' }),
  ]),
  moscow: Object.freeze([
    Object.freeze({ from: '00:00', to: '04:00' }),
    Object.freeze({ from: '07:00', to: '09:00' }),
    Object.freeze({ from: '13:00', to: '24:00' }),
  ]),
})
/** Candidate local hours where the tariff band can change. */
const BAND_BOUNDARY_HOURS = Object.freeze([0, 9, 12, 14, 18])
let activeHolidayCalendar = Object.freeze({})

/**
 * Replace the holiday calendar used by priceBandAt/tariffAt/priceUsage.
 * @param {Record<string, Record<string, string>>|null} calendar Beijing date -> holiday name.
 */
export function setHolidayCalendar(calendar) {
  activeHolidayCalendar = calendar !== null && typeof calendar === 'object' && !Array.isArray(calendar) ? calendar : {}
}

function pad2(value) {
  return value < 10 ? '0' + value : String(value)
}

/** Beijing calendar date key (YYYY-MM-DD) at an instant. @param {number} timeMs epoch milliseconds. */
export function beijingDateKey(timeMs) {
  const beijing = new Date(timeMs + BEIJING_OFFSET_MS)
  return `${beijing.getUTCFullYear()}-${pad2(beijing.getUTCMonth() + 1)}-${pad2(beijing.getUTCDate())}`
}

/** Epoch milliseconds of 00:00 Beijing time on the Beijing day containing timeMs. */
export function beijingDayStart(timeMs) {
  const beijing = new Date(timeMs + BEIJING_OFFSET_MS)
  return Date.UTC(beijing.getUTCFullYear(), beijing.getUTCMonth(), beijing.getUTCDate()) - BEIJING_OFFSET_MS
}

/** Holiday name for the Beijing day containing timeMs, or null. Accepts both year -> date -> name and flat date -> name maps. */
export function holidayNameAt(timeMs, calendar = activeHolidayCalendar) {
  const date = beijingDateKey(timeMs)
  const flat = calendar?.[date]
  if (typeof flat === 'string' && flat.length > 0) return flat
  const byYear = calendar?.[date.slice(0, 4)]
  const name = byYear !== null && typeof byYear === 'object' ? byYear[date] : undefined
  return typeof name === 'string' && name.length > 0 ? name : null
}

/**
 * Official peak-hours rule: Monday–Friday 09:00–12:00 and 14:00–18:00 Beijing
 * time, except Chinese statutory holidays. Weekends and holidays are off-peak
 * all day; make-up working weekends remain off-peak.
 * @param {number} timeMs epoch milliseconds.
 * @param {Record<string, Record<string, string>>} [calendar] holiday map.
 * @returns {'peak'|'offpeak'}
 */
export function priceBandAt(timeMs, calendar = activeHolidayCalendar) {
  const beijing = new Date(timeMs + BEIJING_OFFSET_MS)
  const day = beijing.getUTCDay()
  if (day === 0 || day === 6) return 'offpeak'
  if (holidayNameAt(timeMs, calendar) !== null) return 'offpeak'
  const hour = beijing.getUTCHours() + beijing.getUTCMinutes() / 60 + beijing.getUTCSeconds() / 3600
  return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18) ? 'peak' : 'offpeak'
}

/**
 * Next instant at which the tariff band changes, looking at most nine Beijing
 * days ahead (long enough for a long holiday or a weekend).
 * @param {number} timeMs epoch milliseconds.
 * @param {Record<string, Record<string, string>>} [calendar] holiday map.
 * @returns {{at: number, band: 'peak'|'offpeak'}|null}
 */
export function nextBandChange(timeMs, calendar = activeHolidayCalendar) {
  const band = priceBandAt(timeMs, calendar)
  const dayStart = beijingDayStart(timeMs)
  for (let day = 0; day <= 8; day += 1) {
    for (const hour of BAND_BOUNDARY_HOURS) {
      const at = dayStart + day * DAY_MS + hour * HOUR_MS
      if (at <= timeMs) continue
      const next = priceBandAt(at, calendar)
      if (next !== band) return { at, band: next }
    }
  }
  return null
}

/** Start of the peak window containing timeMs, or null outside peak. */
export function currentPeakWindowStart(timeMs, calendar = activeHolidayCalendar) {
  if (priceBandAt(timeMs, calendar) !== 'peak') return null
  const dayStart = beijingDayStart(timeMs)
  for (const window of PEAK_WINDOWS_BEIJING) {
    const start = dayStart + window.startHour * HOUR_MS
    const end = dayStart + window.endHour * HOUR_MS
    if (timeMs >= start && timeMs < end) return start
  }
  return null
}

/**
 * Seven Beijing calendar days starting today, with absolute peak windows.
 * The renderer shows these windows in both Beijing and Moscow time.
 */
export function buildPeakSchedule(timeMs, calendar = activeHolidayCalendar, days = 7) {
  const result = []
  const firstDayStart = beijingDayStart(timeMs)
  for (let index = 0; index < days; index += 1) {
    const dayStart = firstDayStart + index * DAY_MS
    const noon = dayStart + 12 * HOUR_MS
    const date = beijingDateKey(noon)
    const weekday = new Date(noon + BEIJING_OFFSET_MS).getUTCDay()
    const holidayName = holidayNameAt(noon, calendar)
    const isWeekend = weekday === 0 || weekday === 6
    const kind = isWeekend ? 'weekend' : holidayName !== null ? 'holiday' : 'workday'
    const peakWindows = kind === 'workday'
      ? PEAK_WINDOWS_BEIJING.map(window => ({
        startAt: dayStart + window.startHour * HOUR_MS,
        endAt: dayStart + window.endHour * HOUR_MS,
      }))
      : []
    result.push({
      date,
      dayStartAt: dayStart,
      weekday,
      kind,
      holidayName,
      isWeekend,
      offpeakAllDay: kind !== 'workday',
      peakWindows,
    })
  }
  return result
}

/**
 * Live tariff clock snapshot for the renderer. The client ticks the countdown
 * locally against absolute epoch times, so it costs no network or model calls.
 * @param {number} timeMs epoch milliseconds.
 * @param {Record<string, Record<string, string>>} [calendar] holiday map.
 * @param {{source?: string, fetchedAt?: number|null, checkedAt?: number|null, error?: string|null}} [calendarInfo]
 */
export function buildTariffClock(timeMs, calendar = activeHolidayCalendar, calendarInfo = {}) {
  const band = priceBandAt(timeMs, calendar)
  const next = nextBandChange(timeMs, calendar)
  const beijing = new Date(timeMs + BEIJING_OFFSET_MS)
  const beijingWeekday = beijing.getUTCDay()
  const holidayName = holidayNameAt(timeMs, calendar)
  return {
    now: timeMs,
    band,
    isPeak: band === 'peak',
    holidayName,
    isHoliday: holidayName !== null,
    isWeekend: beijingWeekday === 0 || beijingWeekday === 6,
    beijingDate: beijingDateKey(timeMs),
    beijingWeekday,
    windowStartAt: band === 'peak' ? currentPeakWindowStart(timeMs, calendar) : null,
    nextChangeAt: next === null ? null : next.at,
    nextBand: next === null ? null : next.band,
    schedule: buildPeakSchedule(timeMs, calendar, 7),
    upcomingHolidays: upcomingHolidayRanges(calendar, beijingDateKey(timeMs), 4),
    offpeakLocal: OFFPEAK_LOCAL_WINDOWS,
    calendar: {
      source: typeof calendarInfo.source === 'string' ? calendarInfo.source : 'bundled',
      fetchedAt: typeof calendarInfo.fetchedAt === 'number' ? calendarInfo.fetchedAt : null,
      checkedAt: typeof calendarInfo.checkedAt === 'number' ? calendarInfo.checkedAt : null,
      error: typeof calendarInfo.error === 'string' ? calendarInfo.error : null,
      years: Object.keys(calendar).map(Number).filter(Number.isFinite).sort((a, b) => a - b),
    },
  }
}

/**
 * Resolve the tariff active at one instant.
 * @param {string} modelId provider model id.
 * @param {number} timeMs epoch milliseconds.
 */
export function tariffAt(modelId, timeMs) {
  const id = normalizeModelId(modelId)
  const base = MODEL_TARIFFS[id]
  const band = priceBandAt(timeMs)
  const rates = band === 'peak' ? base.peak : base.offPeak
  const rawId = typeof modelId === 'string' ? modelId.trim().toLowerCase() : ''
  const recognized = id === 'deepseek-v4-pro'
    ? (rawId === 'deepseek-v4-pro' || rawId.startsWith('deepseek-v4-pro'))
    : (rawId === 'deepseek-flash' || rawId.startsWith('deepseek-flash') || rawId.startsWith('deepseek-v4-flash') || /^deepseek-v4(?:\.1)?-flash(?:-|$)/.test(rawId) || rawId === 'deepseek-chat' || rawId === 'deepseek-reasoner')
  return {
    modelId: id,
    modelName: base.name,
    verified: recognized,
    originalModelId: rawId || null,
    band,
    cacheHitPerMillion: rates.cacheHit,
    cacheMissPerMillion: rates.cacheMiss,
    outputPerMillion: rates.output,
  }
}

/**
 * Normalize one provider usage sample (tokens are disjoint: uncached input,
 * cached-read input, cache-write input, output). Invalid counts degrade to zero
 * rather than corrupting the money calculation.
 */
export function normalizeUsage(raw) {
  const count = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
  const uncachedInputTokens = count(raw?.inputTokens)
  const cacheReadTokens = count(raw?.cacheReadTokens)
  const cacheWriteTokens = count(raw?.cacheWriteTokens)
  const outputTokens = count(raw?.outputTokens)
  const reasoningTokens = count(raw?.reasoningTokens)
  const inputTokens = uncachedInputTokens + cacheReadTokens + cacheWriteTokens
  const computedTotal = inputTokens + outputTokens
  const totalTokens = typeof raw?.totalTokens === 'number' && Number.isFinite(raw.totalTokens) && raw.totalTokens >= computedTotal
    ? raw.totalTokens
    : computedTotal
  return {
    uncachedInputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
    reasoningTokens,
    inputTokens,
    totalTokens,
  }
}

/** An empty usage/cost accumulator. */
export function emptyUsage() {
  return {
    uncachedInputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    inputTokens: 0,
    totalTokens: 0,
    costCny: 0,
    calls: 0,
  }
}

/** Add one normalized usage sample and its CNY cost into an accumulator. */
export function addUsage(target, usage, costCny) {
  target.uncachedInputTokens += usage.uncachedInputTokens
  target.cacheReadTokens += usage.cacheReadTokens
  target.cacheWriteTokens += usage.cacheWriteTokens
  target.outputTokens += usage.outputTokens
  target.reasoningTokens += usage.reasoningTokens
  target.inputTokens += usage.inputTokens
  target.totalTokens += usage.totalTokens
  target.costCny += costCny
  target.calls += 1
  return target
}

/**
 * Price one usage sample at the instant it was billed.
 * @returns {{ usage: ReturnType<typeof normalizeUsage>, costCny: number, tariff: ReturnType<typeof tariffAt> }}
 */
export function priceUsage(rawUsage, modelId, timeMs) {
  const usage = normalizeUsage(rawUsage)
  const tariff = tariffAt(modelId, timeMs)
  // Cache writes are billed at the cache-miss input price for this provider.
  const missTokens = usage.uncachedInputTokens + usage.cacheWriteTokens
  const costCny = (
    missTokens * tariff.cacheMissPerMillion
    + usage.cacheReadTokens * tariff.cacheHitPerMillion
    + usage.outputTokens * tariff.outputPerMillion
  ) / 1_000_000
  return { usage, costCny, tariff }
}
