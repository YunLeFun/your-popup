import type {
  BridgeToMainMessage,
  MainToBridgeMessage,
  SerializableTool,
  TabToolsSnapshot,
  ToolExecutionResponse,
} from '~/features/webmcp/types'
import { normalizeSchema, safeSerialize } from '~/features/webmcp/schema'
import { PROTOCOL_CHANNEL } from '~/features/webmcp/types'
import { onMessage, sendMessage } from '~/shared/messaging'

interface PendingRequest<T> {
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
  timer: ReturnType<typeof setTimeout>
}

const MAX_TOOLS_PER_SNAPSHOT = 200
const MAX_SCHEMA_BYTES = 32 * 1024

function getSafeTargetOrigin(): string {
  try {
    const origin = window.location?.origin
    if (origin && origin !== 'null')
      return origin
  }
  catch {
    // Ignore restricted origin reads
  }
  return '*'
}

function getExpectedEventOrigin(): string | null {
  try {
    return window.location?.origin ?? null
  }
  catch {
    return null
  }
}

function getBrowserOwnedOrigin(): string {
  try {
    const origin = window.location?.origin
    if (origin && origin !== 'null')
      return origin
    return window.location?.href ?? ''
  }
  catch {
    return ''
  }
}

function createUniqueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    return crypto.randomUUID()
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function sanitizeTools(rawTools: unknown): SerializableTool[] {
  if (!Array.isArray(rawTools))
    return []

  const validSources = new Set(['native-imperative', 'polyfill-imperative', 'declarative-form'])
  const sanitized: SerializableTool[] = []

  for (const item of rawTools) {
    if (sanitized.length >= MAX_TOOLS_PER_SNAPSHOT)
      break
    if (!item || typeof item !== 'object')
      continue

    const candidate = item as Record<string, unknown>
    if (typeof candidate.name !== 'string' || !candidate.name.trim())
      continue

    const source = typeof candidate.source === 'string' && validSources.has(candidate.source)
      ? (candidate.source as SerializableTool['source'])
      : 'polyfill-imperative'

    let normalizedSchema = normalizeSchema(candidate.inputSchema as SerializableTool['inputSchema'])
    if (normalizedSchema) {
      try {
        if (JSON.stringify(normalizedSchema).length > MAX_SCHEMA_BYTES)
          normalizedSchema = undefined
      }
      catch {
        normalizedSchema = undefined
      }
    }

    sanitized.push({
      name: candidate.name.slice(0, 256),
      description: typeof candidate.description === 'string'
        ? candidate.description.slice(0, 2000)
        : '',
      inputSchema: normalizedSchema,
      annotations: candidate.annotations && typeof candidate.annotations === 'object'
        ? (safeSerialize(candidate.annotations) as SerializableTool['annotations'])
        : undefined,
      source,
      autoSubmit: typeof candidate.autoSubmit === 'boolean'
        ? candidate.autoSubmit
        : undefined,
    })
  }

  return sanitized
}

function buildAuthoritativeSnapshot(rawSnapshot: unknown, documentToken: string): TabToolsSnapshot | null {
  if (!rawSnapshot || typeof rawSnapshot !== 'object')
    return null

  const candidate = rawSnapshot as Record<string, unknown>
  const mode = candidate.mode === 'native' || candidate.mode === 'polyfill'
    ? candidate.mode
    : 'polyfill'

  // Always derive origin, url, title, and documentToken from browser-owned ISOLATED world state
  return {
    documentToken,
    origin: getBrowserOwnedOrigin(),
    url: window.location?.href ?? '',
    title: document.title ?? '',
    mode,
    tools: sanitizeTools(candidate.tools),
    updatedAt: Date.now(),
  }
}

function sanitizeExecutionResponse(rawExecution: unknown): ToolExecutionResponse | null {
  if (!rawExecution || typeof rawExecution !== 'object')
    return null
  const candidate = rawExecution as Record<string, unknown>
  if (typeof candidate.ok !== 'boolean')
    return null

  return {
    ok: candidate.ok,
    result: candidate.ok
      ? safeSerialize(candidate.result)
      : undefined,
    error: typeof candidate.error === 'string'
      ? candidate.error
      : undefined,
    uncertainOutcome: typeof candidate.uncertainOutcome === 'boolean'
      ? candidate.uncertainOutcome
      : undefined,
    durationMs: typeof candidate.durationMs === 'number' && Number.isFinite(candidate.durationMs)
      ? candidate.durationMs
      : 0,
    executedAt: typeof candidate.executedAt === 'number' && Number.isFinite(candidate.executedAt)
      ? candidate.executedAt
      : Date.now(),
  }
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  main(ctx) {
    const documentToken = createUniqueId()
    const pendingSnapshotRequests = new Map<string, PendingRequest<TabToolsSnapshot>>()
    const pendingExecuteRequests = new Map<string, PendingRequest<ToolExecutionResponse>>()
    let lastSyncedSignature = ''

    function rejectAllPending(reason: Error): void {
      for (const req of pendingSnapshotRequests.values()) {
        clearTimeout(req.timer)
        req.reject(reason)
      }
      pendingSnapshotRequests.clear()

      for (const req of pendingExecuteRequests.values()) {
        clearTimeout(req.timer)
        req.reject(reason)
      }
      pendingExecuteRequests.clear()
    }

    function postToMain(message: BridgeToMainMessage): void {
      window.postMessage(message, getSafeTargetOrigin())
    }

    function requestToolsFromMain(): Promise<TabToolsSnapshot> {
      const requestId = createUniqueId()
      return new Promise<TabToolsSnapshot>((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingSnapshotRequests.delete(requestId)
          reject(new Error('Timed out waiting for WebMCP tools snapshot from page'))
        }, 2000)

        pendingSnapshotRequests.set(requestId, { resolve, reject, timer })
        postToMain({
          channel: PROTOCOL_CHANNEL,
          direction: 'bridge-to-main',
          type: 'GET_TOOLS',
          requestId,
        })
      })
    }

    function executeToolInMain(
      toolName: string,
      args: Record<string, unknown>,
      expectedDocumentToken: string,
    ): Promise<ToolExecutionResponse> {
      if (expectedDocumentToken !== documentToken) {
        return Promise.resolve({
          ok: false,
          error: 'Document navigated or reloaded before execution',
          durationMs: 0,
          executedAt: Date.now(),
        })
      }

      const requestId = createUniqueId()
      const plainArgs = (safeSerialize(args ?? {}) as Record<string, unknown>) ?? {}

      return new Promise<ToolExecutionResponse>((resolve) => {
        const timer = setTimeout(() => {
          pendingExecuteRequests.delete(requestId)
          resolve({
            ok: false,
            uncertainOutcome: true,
            error: `Execution of "${toolName}" timed out after 30s — the page action may still have completed.`,
            durationMs: 30000,
            executedAt: Date.now(),
          })
        }, 30000)

        pendingExecuteRequests.set(requestId, {
          resolve,
          reject: (err) => {
            resolve({
              ok: false,
              uncertainOutcome: true,
              error: err instanceof Error
                ? err.message
                : String(err),
              durationMs: 0,
              executedAt: Date.now(),
            })
          },
          timer,
        })

        postToMain({
          channel: PROTOCOL_CHANNEL,
          direction: 'bridge-to-main',
          type: 'EXECUTE_TOOL',
          requestId,
          toolName,
          args: plainArgs,
        })
      })
    }

    function onWindowMessage(event: MessageEvent): void {
      if (event.source !== window)
        return

      const expectedOrigin = getExpectedEventOrigin()
      if (expectedOrigin !== null && event.origin !== expectedOrigin)
        return

      const data = event.data as Partial<MainToBridgeMessage> | undefined
      if (!data || typeof data !== 'object' || data.channel !== PROTOCOL_CHANNEL || data.direction !== 'main-to-bridge')
        return

      if (data.type === 'TOOLS_SNAPSHOT') {
        const snapshot = buildAuthoritativeSnapshot(data.snapshot, documentToken)
        if (!snapshot)
          return

        if (typeof data.requestId === 'string' && pendingSnapshotRequests.has(data.requestId)) {
          const pending = pendingSnapshotRequests.get(data.requestId)!
          pendingSnapshotRequests.delete(data.requestId)
          clearTimeout(pending.timer)
          pending.resolve(snapshot)
          lastSyncedSignature = JSON.stringify({ mode: snapshot.mode, tools: snapshot.tools })
          // Cache solicited snapshot silently without triggering a broadcast refresh loop
          void sendMessage('syncTabTools', { snapshot, silent: true }).catch(() => {})
        }
        else if (data.requestId === undefined) {
          const signature = JSON.stringify({ mode: snapshot.mode, tools: snapshot.tools })
          if (signature === lastSyncedSignature)
            return
          lastSyncedSignature = signature
          void sendMessage('syncTabTools', { snapshot, silent: false }).catch(() => {
            // Background service worker may be starting up or extension reloaded
          })
        }
        return
      }

      if (data.type === 'EXECUTE_RESULT' && typeof data.requestId === 'string') {
        const pending = pendingExecuteRequests.get(data.requestId)
        if (!pending)
          return

        const execution = sanitizeExecutionResponse(data.execution)
        if (!execution)
          return

        pendingExecuteRequests.delete(data.requestId)
        clearTimeout(pending.timer)
        pending.resolve(execution)
      }
    }

    window.addEventListener('message', onWindowMessage)

    const removeGetToolsListener = onMessage('getPageTools', () => requestToolsFromMain())
    const removeExecuteListener = onMessage('executePageTool', ({ data }) =>
      executeToolInMain(data.toolName, data.args, data.expectedDocumentToken))

    ctx.onInvalidated(() => {
      window.removeEventListener('message', onWindowMessage)
      removeGetToolsListener()
      removeExecuteListener()
      rejectAllPending(new Error('Extension context invalidated'))
    })
  },
})
