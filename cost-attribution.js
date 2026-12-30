/**
 * Stage 14: evidence-aware task cost attribution.
 *
 * Costs are accepted only from explicit non-negative measured rows with a
 * recognized component and source. Missing components remain unknown. Duplicate
 * reference IDs are counted once to prevent parent/child double attribution.
 */
const COMPONENTS = Object.freeze(['provider', 'subagent', 'compaction'])
const SOURCES = Object.freeze({
  provider: new Set(['provider-usage', 'provider-invoice']),
  subagent: new Set(['subagent-provider-usage', 'subagent-invoice']),
  compaction: new Set(['compaction-provider-usage', 'compaction-invoice']),
})

export function normalizeCostRow(row = {}) {
  const component = COMPONENTS.includes(row.component) ? row.component : null
  const source = typeof row.source === 'string' ? row.source : null
  const amountCny = Number.isFinite(row.amountCny) && row.amountCny >= 0 ? row.amountCny : null
  const referenceId = typeof row.referenceId === 'string' && row.referenceId.trim()
    ? row.referenceId.trim().slice(0, 180) : null
  const verified = component !== null && SOURCES[component].has(source) && amountCny !== null && referenceId !== null
  return { component, source, amountCny, referenceId, verified }
}

export function attributeTaskCosts(rows = [], { expectedComponents = COMPONENTS } = {}) {
  const normalized = Array.isArray(rows) ? rows.map(normalizeCostRow) : []
  const seen = new Set()
  const accepted = []
  let duplicates = 0
  for (const row of normalized) {
    if (!row.verified) continue
    if (seen.has(row.referenceId)) { duplicates += 1; continue }
    seen.add(row.referenceId)
    accepted.push(row)
  }
  const expectedInput = Array.isArray(expectedComponents) ? expectedComponents : COMPONENTS
  const expected = [...new Set(expectedInput.filter(item => COMPONENTS.includes(item)))]
  const components = Object.fromEntries(COMPONENTS.map(component => {
    const matching = accepted.filter(row => row.component === component)
    return [component, {
      costCny: matching.length ? matching.reduce((sum, row) => sum + row.amountCny, 0) : null,
      rows: matching.length,
      covered: expected.includes(component) ? matching.length > 0 : null,
    }]
  }))
  const complete = expected.length > 0 && expected.every(component => components[component].covered === true)
  return {
    components,
    totalCostCny: complete ? expected.reduce((sum, component) => sum + components[component].costCny, 0) : null,
    expectedComponents: expected,
    coveredComponents: expected.filter(component => components[component].covered),
    coverage: expected.length ? expected.filter(component => components[component].covered).length / expected.length : 0,
    complete,
    acceptedRows: accepted.length,
    rejectedRows: normalized.length - accepted.length - duplicates,
    duplicateRows: duplicates,
    evidence: complete ? 'complete-component-attribution' : 'incomplete-component-attribution',
  }
}
