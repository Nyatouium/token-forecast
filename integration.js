/**
 * Stage 6/13: host integration diagnostics.
 * Reports observable DSH capabilities without assuming unavailable APIs.
 */
import { dshCapabilities } from './dsh-api.js'

const REQUIRED = Object.freeze(['agentLookup'])
const OPTIONAL = Object.freeze([
  'agentList', 'defaultModelSelection', 'modelCatalog', 'sessionModelSelection',
  'compaction', 'subagentDescendants', 'subagentInterrupt', 'subagentRoot',
  'sessionFlush', 'workingDirectoryLookup',
  'handoffCreate', 'handoffCancel', 'workspaceLookup', 'agentPresetLookup',
])

export function buildIntegrationDiagnostics(ctx, {
  benchmarkSampleCount = 0,
  benchmarkStorageLoaded = false,
  sessionUsageCount = 0,
  subagentDiscovery = 'unknown',
  runtimeValidation = null,
  qualityEvaluator = null,
} = {}) {
  const capabilities = dshCapabilities(ctx)
  const required = Object.fromEntries(REQUIRED.map(key => [key, capabilities[key] === true]))
  const optional = Object.fromEntries(OPTIONAL.map(key => [key, capabilities[key] === true]))
  const missingRequired = Object.keys(required).filter(key => !required[key])
  const hostStatus = missingRequired.length ? 'degraded' : 'connected'
  const persistenceStatus = benchmarkStorageLoaded ? 'loaded' : 'empty-or-unavailable'
  const usageStatus = sessionUsageCount > 0 ? 'observed' : 'no-provider-usage'
  const trustedEvaluator = qualityEvaluator?.source === 'trusted-adapter' && qualityEvaluator?.verified === true
  const evaluator = qualityEvaluator && typeof qualityEvaluator === 'object'
    ? {
        verified: trustedEvaluator,
        source: trustedEvaluator ? 'trusted-adapter' : 'unverified',
        evaluatorId: typeof qualityEvaluator.evaluatorId === 'string' ? qualityEvaluator.evaluatorId.slice(0, 100) : null,
        rubricVersion: typeof qualityEvaluator.rubricVersion === 'string' ? qualityEvaluator.rubricVersion.slice(0, 100) : null,
      }
    : { verified: false, source: 'unavailable', evaluatorId: null, rubricVersion: null }
  return {
    checkedAt: Date.now(), hostStatus, required, optional, missingRequired,
    benchmark: {
      storageStatus: persistenceStatus,
      sampleCount: Number.isInteger(benchmarkSampleCount) && benchmarkSampleCount >= 0 ? benchmarkSampleCount : 0,
    },
    telemetry: { usageStatus, providerUsageRows: Math.max(0, Number(sessionUsageCount) || 0) },
    subagents: { discovery: ['available', 'unavailable', 'error', 'unknown'].includes(subagentDiscovery) ? subagentDiscovery : 'unknown' },
    qualityEvaluator: evaluator,
    liveDshVerified: runtimeValidation?.liveDshVerified === true,
    runtimeValidation: runtimeValidation && typeof runtimeValidation === 'object' ? runtimeValidation : null,
    note: runtimeValidation?.liveDshVerified === true
      ? 'Live session-read and plugin-storage probes succeeded; benchmark savings still require independent evidence.'
      : 'Capability inspection alone is not a live DSH runtime verification.',
  }
}
