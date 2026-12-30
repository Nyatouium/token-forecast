/**
 * Chinese public holidays used by the DeepSeek peak/off-peak tariff clock.
 *
 * DeepSeek billing treats every weekend and every Chinese statutory holiday as
 * off-peak all day, even when a weekend is a make-up working day (调休).  The
 * bundled data below therefore contains only the official days off.
 *
 * The calendar is refreshed from the internet by the Host when DSH starts and
 * cached in `<DSH home>/token-forecast/holidays.json`; this module holds the
 * offline fallback (2025-2027) and pure parsing/merging helpers.
 */

/** Offline fallback: year -> Beijing date (YYYY-MM-DD) -> holiday name. */
export const BUNDLED_HOLIDAYS = Object.freeze({
  2025: Object.freeze({
    '2025-01-01': '元旦',
    '2025-01-28': '春节',
    '2025-01-29': '春节',
    '2025-01-30': '春节',
    '2025-01-31': '春节',
    '2025-02-01': '春节',
    '2025-02-02': '春节',
    '2025-02-03': '春节',
    '2025-02-04': '春节',
    '2025-04-04': '清明节',
    '2025-04-05': '清明节',
    '2025-04-06': '清明节',
    '2025-05-01': '劳动节',
    '2025-05-02': '劳动节',
    '2025-05-03': '劳动节',
    '2025-05-04': '劳动节',
    '2025-05-05': '劳动节',
    '2025-05-31': '端午节',
    '2025-06-01': '端午节',
    '2025-06-02': '端午节',
    '2025-10-01': '国庆节、中秋节',
    '2025-10-02': '国庆节、中秋节',
    '2025-10-03': '国庆节、中秋节',
    '2025-10-04': '国庆节、中秋节',
    '2025-10-05': '国庆节、中秋节',
    '2025-10-06': '国庆节、中秋节',
    '2025-10-07': '国庆节、中秋节',
    '2025-10-08': '国庆节、中秋节',
  }),
  2026: Object.freeze({
    '2026-01-01': '元旦',
    '2026-01-02': '元旦',
    '2026-01-03': '元旦',
    '2026-02-15': '春节',
    '2026-02-16': '春节',
    '2026-02-17': '春节',
    '2026-02-18': '春节',
    '2026-02-19': '春节',
    '2026-02-20': '春节',
    '2026-02-21': '春节',
    '2026-02-22': '春节',
    '2026-02-23': '春节',
    '2026-04-04': '清明节',
    '2026-04-05': '清明节',
    '2026-04-06': '清明节',
    '2026-05-01': '劳动节',
    '2026-05-02': '劳动节',
    '2026-05-03': '劳动节',
    '2026-05-04': '劳动节',
    '2026-05-05': '劳动节',
    '2026-06-19': '端午节',
    '2026-06-20': '端午节',
    '2026-06-21': '端午节',
    '2026-09-25': '中秋节',
    '2026-09-26': '中秋节',
    '2026-09-27': '中秋节',
    '2026-10-01': '国庆节',
    '2026-10-02': '国庆节',
    '2026-10-03': '国庆节',
    '2026-10-04': '国庆节',
    '2026-10-05': '国庆节',
    '2026-10-06': '国庆节',
    '2026-10-07': '国庆节',
  }),
  2027: Object.freeze({
    '2027-01-01': '元旦',
    '2027-01-02': '元旦',
    '2027-01-03': '元旦',
    '2027-02-05': '春节',
    '2027-02-06': '春节',
    '2027-02-07': '春节',
    '2027-02-08': '春节',
    '2027-02-09': '春节',
    '2027-02-10': '春节',
    '2027-02-11': '春节',
    '2027-02-12': '春节',
    '2027-02-13': '春节',
    '2027-04-03': '清明节',
    '2027-04-04': '清明节',
    '2027-04-05': '清明节',
    '2027-05-01': '劳动节',
    '2027-05-02': '劳动节',
    '2027-05-03': '劳动节',
    '2027-05-04': '劳动节',
    '2027-05-05': '劳动节',
    '2027-06-09': '端午节',
    '2027-09-15': '中秋节',
    '2027-10-01': '国庆节',
    '2027-10-02': '国庆节',
    '2027-10-03': '国庆节',
    '2027-10-04': '国庆节',
    '2027-10-05': '国庆节',
    '2027-10-06': '国庆节',
    '2027-10-07': '国庆节',
  }),
})

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/
const HOLIDAY_NAME_FALLBACK = '节假日'

function isValidHolidayDate(date, year) {
  if (typeof date !== 'string' || !DATE_KEY_RE.test(date)) return false
  if (!date.startsWith(String(year) + '-')) return false
  const time = Date.parse(date + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date
}

function cleanName(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : HOLIDAY_NAME_FALLBACK
}

/**
 * Parse https://timor.tech/api/holiday/year/<year> (holiday entries only).
 * @returns {Record<string, string>|null} date -> name, or null when unusable.
 */
export function parseTimorHolidays(payload, year) {
  if (!Number.isSafeInteger(year) || payload === null || typeof payload !== 'object') return null
  if (payload.code !== 0 || payload.holiday === null || typeof payload.holiday !== 'object') return null
  const result = {}
  for (const item of Object.values(payload.holiday)) {
    if (item === null || typeof item !== 'object' || item.holiday !== true) continue
    const date = typeof item.date === 'string' ? item.date : ''
    if (!isValidHolidayDate(date, year)) continue
    result[date] = cleanName(item.name)
  }
  return Object.keys(result).length > 0 ? result : null
}

/**
 * Parse https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/<year>.json.
 * Only `isOffDay` entries are holidays; make-up working days are ignored.
 * @returns {Record<string, string>|null} date -> name, or null when unusable.
 */
export function parseHolidayCn(payload, year) {
  if (!Number.isSafeInteger(year) || payload === null || typeof payload !== 'object' || !Array.isArray(payload.days)) return null
  const result = {}
  for (const item of payload.days) {
    if (item === null || typeof item !== 'object' || item.isOffDay !== true) continue
    const date = typeof item.date === 'string' ? item.date : ''
    if (!isValidHolidayDate(date, year)) continue
    result[date] = cleanName(item.name)
  }
  return Object.keys(result).length > 0 ? result : null
}

/**
 * Merge holiday maps; later sources override earlier ones for the same date.
 * @param {...(object|null|undefined)} sources year -> date -> name maps.
 * @returns {Record<string, Record<string, string>>} new merged map.
 */
export function mergeHolidayYears(...sources) {
  const merged = {}
  for (const source of sources) {
    if (source === null || typeof source !== 'object' || Array.isArray(source)) continue
    for (const [year, days] of Object.entries(source)) {
      if (!/^\d{4}$/.test(year) || days === null || typeof days !== 'object' || Array.isArray(days)) continue
      const target = merged[year] ?? (merged[year] = {})
      for (const [date, name] of Object.entries(days)) {
        if (!DATE_KEY_RE.test(date) || typeof name !== 'string' || name.length === 0) continue
        target[date] = name
      }
    }
  }
  return merged
}

function nextDateKey(dateKey) {
  const time = Date.parse(dateKey + 'T00:00:00Z')
  if (!Number.isFinite(time)) return null
  return new Date(time + 86_400_000).toISOString().slice(0, 10)
}

/**
 * Consecutive holiday days grouped into ranges, starting from `fromDateKey`.
 * Used by the Peak tab for the "upcoming holidays" list.
 * @param {Record<string, Record<string, string>>} calendar merged holiday map.
 * @param {string} fromDateKey Beijing date key (YYYY-MM-DD).
 * @param {number} limit maximum number of ranges.
 * @returns {Array<{name: string, startDate: string, endDate: string, days: number}>}
 */
export function upcomingHolidayRanges(calendar, fromDateKey, limit = 4) {
  if (calendar === null || typeof calendar !== 'object' || !DATE_KEY_RE.test(String(fromDateKey))) return []
  const entries = []
  for (const days of Object.values(calendar)) {
    if (days === null || typeof days !== 'object') continue
    for (const [date, name] of Object.entries(days)) {
      if (DATE_KEY_RE.test(date) && typeof name === 'string' && name.length > 0) entries.push({ date, name })
    }
  }
  entries.sort((a, b) => a.date.localeCompare(b.date))
  const groups = []
  for (const entry of entries) {
    const last = groups[groups.length - 1]
    if (last !== undefined && last.name === entry.name && nextDateKey(last.endDate) === entry.date) {
      last.endDate = entry.date
      last.days += 1
    } else {
      groups.push({ name: entry.name, startDate: entry.date, endDate: entry.date, days: 1 })
    }
  }
  return groups.filter(group => group.endDate >= fromDateKey).slice(0, Math.max(0, limit))
}
