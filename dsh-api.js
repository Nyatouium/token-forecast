/**
 * Single boundary between @local/token-forecast and the DSH host.
 *
 * Every optional DSH service this plugin uses is resolved here, and every
 * capability check goes through `dshCapabilities`. When a DSH release renames
 * or moves one of these services, only this module needs to change; the
 * controller falls back to "unavailable" instead of throwing somewhere deep
 * inside a feature.
 *
 * Keep this module dependency-free: it is imported by the host controller and
 * by the standalone contract tests.
 */

/** Names of the optional DSH services the plugin may call. */
export const DSH_SERVICE_NAMES = Object.freeze([
  'agents',
  'compaction',
  'agentDefaultModel',
  'agentPresets',
  'modelController',
  'sessionController',
  'subagents',
  'sessions',
  'workspaceRegistry',
  'workingDirectory',
])

/**
 * Resolve a DSH service from a Cordis context.
 *
 * Uses `ctx.get(name)` when available and never throws: a missing or
 * misbehaving host method/accessor yields `undefined`.
 * @param {object} ctx Cordis context (or any object with get()/bare services).
 * @param {string} name service name from DSH_SERVICE_NAMES.
 * @returns {object|undefined} live service instance, or undefined.
 */
export function resolveDshService(ctx, name) {
  if (ctx === null || ctx === undefined) return undefined
  try {
    if (typeof ctx.get === 'function') {
      const service = ctx.get(name)
      if (service !== undefined && service !== null) return service
    }
  } catch { /* service is not visible to this context */ }
  try {
    const direct = ctx[name]
    if (direct !== undefined && direct !== null) return direct
  } catch { /* accessor threw */ }
  return undefined
}

/**
 * Inspect which host capabilities are currently provided.
 *
 * Each entry is a boolean: true only when the service exists AND the specific
 * method the feature needs is callable. Capabilities are re-read on every call
 * so a service that appears after plugin start is picked up.
 * @param {object} ctx Cordis context.
 * @returns object of boolean capabilities, all false on an empty context.
 */
export function dshCapabilities(ctx) {
  const compaction = resolveDshService(ctx, 'compaction')
  const agents = resolveDshService(ctx, 'agents')
  const defaults = resolveDshService(ctx, 'agentDefaultModel')
  const modelController = resolveDshService(ctx, 'modelController')
  const sessionController = resolveDshService(ctx, 'sessionController')
  const subagents = resolveDshService(ctx, 'subagents')
  const sessions = resolveDshService(ctx, 'sessions')
  const workingDirectory = resolveDshService(ctx, 'workingDirectory')
  const workspaceRegistry = resolveDshService(ctx, 'workspaceRegistry')
  const agentPresets = resolveDshService(ctx, 'agentPresets')
  return {
    /** A live agent can be looked up by session id. */
    agentLookup: typeof agents?.get === 'function',
    /** All live agents can be listed (pending-injection cleanup, notifications). */
    agentList: typeof agents?.list === 'function',
    /** Default model selection for a session without history. */
    defaultModelSelection: typeof defaults?.currentSelection === 'function',
    /** Model catalog with reasoning efforts and explicit effort application. */
    modelCatalog: typeof modelController?.catalog === 'function',
    /** Explicit reasoning-effort selection on a session. */
    sessionModelSelection: typeof sessionController?.selectModel === 'function',
    /** Compaction service: conservative compactNow and/or forced compactRange. */
    compaction: typeof compaction?.compactNow === 'function' || typeof compaction?.compactRange === 'function',
    /** Descendant subagent listing for cost attribution. */
    subagentDescendants: typeof subagents?.listDescendants === 'function',
    /** Subagent interruption (one of the two supported methods). */
    subagentInterrupt: typeof subagents?.interrupt === 'function' || typeof subagents?.interruptByUser === 'function',
    /** Resolve a subagent's root chat. */
    subagentRoot: typeof subagents?.rootOf === 'function',
    /** Flush a session to disk before compaction. */
    sessionFlush: typeof sessions?.flush === 'function',
    /** Per-session working directory for command resolution. */
    workingDirectoryLookup: typeof workingDirectory?.get === 'function',
    /** Create a new chat and admit its first prompt through the Session Controller. */
    handoffCreate: typeof sessionController?.create === 'function' && typeof sessionController?.prompt === 'function',
    /** Cancel an active chat turn before a handoff. */
    handoffCancel: typeof sessionController?.cancel === 'function',
    /** Locate the current Workspace so the new chat stays in the same project. */
    workspaceLookup: typeof workspaceRegistry?.resolveBySession === 'function',
    /** Preserve the current Agent preset in the new chat. */
    agentPresetLookup: typeof agentPresets?.presetForSession === 'function',
  }
}
