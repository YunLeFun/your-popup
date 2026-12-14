import type {
  BridgeToMainMessage,
  MainToBridgeMessage,
  ModelContextApi,
  ModelContextTestingApi,
  ModelContextToolHandle,
  SerializableTool,
  TabToolsSnapshot,
  ToolExecutionResponse,
  WebMcpRegisterOptions,
  WebMcpRuntimeMode,
  WebMcpToolDefinition,
} from './types'
import { executeDeclarativeFormTool, scanDeclarativeFormTools } from './form-scanner'
import { normalizeSchema, safeSerialize } from './schema'
import { PROTOCOL_CHANNEL } from './types'

const RUNTIME_GUARD_SYMBOL = Symbol.for('your-popup:webmcp-runtime')
const WRAPPED_FN_SYMBOL = Symbol.for('your-popup:webmcp-wrapped')

interface RegisteredToolEntry {
  tool: WebMcpToolDefinition
  meta: SerializableTool
  cleanupAbort?: () => void
}

interface HostWithModelContext {
  modelContext?: ModelContextApi
  modelContextTesting?: ModelContextTestingApi
}

interface WrappedMethodRestore {
  target: ModelContextApi
  key: 'registerTool' | 'unregisterTool' | 'provideContext' | 'clearContext'
  original: unknown
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return Boolean(value && (typeof value === 'object' || typeof value === 'function') && typeof (value as PromiseLike<unknown>).then === 'function')
}

function toSerializableTool(
  tool: Pick<WebMcpToolDefinition, 'name' | 'description' | 'inputSchema' | 'annotations'>,
  source: SerializableTool['source'],
): SerializableTool {
  return {
    name: tool.name,
    description: tool.description?.trim() ?? '',
    inputSchema: normalizeSchema(tool.inputSchema),
    annotations: tool.annotations
      ? (safeSerialize(tool.annotations) as SerializableTool['annotations'])
      : undefined,
    source,
  }
}

function parseTestingResult(raw: unknown): unknown {
  if (typeof raw !== 'string')
    return raw
  try {
    return JSON.parse(raw)
  }
  catch {
    return raw
  }
}

function getTargetOrigin(win: Window): string {
  try {
    const origin = win.location?.origin
    if (origin && origin !== 'null')
      return origin
  }
  catch {
    // Ignore restricted origin reads
  }
  return '*'
}

function getExpectedEventOrigin(win: Window): string | null {
  try {
    return win.location?.origin ?? null
  }
  catch {
    return null
  }
}

function isValidToolName(name: unknown): name is string {
  return typeof name === 'string' && name.trim().length > 0 && name.length <= 256
}

/**
 * Install the Your Popup WebMCP runtime into a Main World `Window`/`Document`.
 *
 * - When a native `document.modelContext` (or `navigator.modelContext`) is already present,
 *   it wraps registration methods transparently (restoring them on teardown) and prefers
 *   native discovery (`modelContext.getTools()` / legacy `modelContextTesting.listTools()`)
 *   and native execution (`modelContext.executeTool()` / `modelContextTesting.executeTool()`)
 *   so Chrome DevTools and Google's official WebMCP Inspector remain synchronized.
 * - When no native implementation exists, it installs a configurable spec-aligned polyfill on
 *   `document.modelContext` and `navigator.modelContext` supporting `registerTool`,
 *   `unregisterTool`, `getTools`, `executeTool`, and `toolchange` events without browser flags.
 *
 * @param win - Target browser Window
 * @param doc - Target Document
 * @returns Cleanup function to detach listeners, observers, wrappers, and guards
 */
export function installWebMcpRuntime(win: Window, doc: Document): () => void {
  const guardedDoc = doc as Document & { [RUNTIME_GUARD_SYMBOL]?: () => void }
  if (typeof guardedDoc[RUNTIME_GUARD_SYMBOL] === 'function')
    return guardedDoc[RUNTIME_GUARD_SYMBOL]

  const docHost = doc as unknown as HostWithModelContext
  const navHost = win.navigator as unknown as HostWithModelContext | undefined

  const nativeDocMc = docHost.modelContext
  const nativeNavMc = navHost?.modelContext
  const primaryNativeMc = nativeDocMc ?? nativeNavMc
  const hasNative = Boolean(primaryNativeMc)
  const mode: WebMcpRuntimeMode = hasNative
    ? 'native'
    : 'polyfill'

  const registry = new Map<string, RegisteredToolEntry>()
  const restoredMethods: WrappedMethodRestore[] = []
  const polyfillListeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
  let syncTimer: ReturnType<typeof setTimeout> | undefined
  let observer: MutationObserver | undefined
  let removeNativeToolChangeListener: (() => void) | undefined

  function getTestingApi(): ModelContextTestingApi | undefined {
    return docHost.modelContextTesting ?? navHost?.modelContextTesting
  }

  function emitPolyfillToolChange(): void {
    const listeners = polyfillListeners.get('toolchange')
    if (!listeners || listeners.size === 0)
      return
    const event = typeof Event === 'function'
      ? new Event('toolchange')
      : ({ type: 'toolchange' } as Event)
    for (const listener of Array.from(listeners)) {
      try {
        if (typeof listener === 'function')
          listener.call(docHost.modelContext, event)
        else
          listener.handleEvent(event)
      }
      catch {
        // Isolate user listener exceptions
      }
    }
  }

  function removeEntry(name: string): void {
    const existing = registry.get(name)
    if (!existing)
      return
    existing.cleanupAbort?.()
    registry.delete(name)
  }

  function recordEntry(tool: WebMcpToolDefinition, options?: WebMcpRegisterOptions): void {
    removeEntry(tool.name)

    const source = mode === 'native'
      ? 'native-imperative'
      : 'polyfill-imperative'
    const entry: RegisteredToolEntry = {
      tool,
      meta: toSerializableTool(tool, source),
    }

    if (options?.signal) {
      const onAbort = (): void => {
        removeEntry(tool.name)
        if (mode === 'polyfill')
          emitPolyfillToolChange()
        scheduleSync()
      }
      options.signal.addEventListener('abort', onAbort, { once: true })
      entry.cleanupAbort = () => options.signal?.removeEventListener('abort', onAbort)
    }

    registry.set(tool.name, entry)
  }

  function isHandleOwnedByCurrentDocument(handle: ModelContextToolHandle): boolean {
    const candidate = handle as ModelContextToolHandle & {
      source?: unknown
      window?: unknown
      document?: unknown
      ownerDocument?: unknown
    }
    if (candidate.source !== undefined && candidate.source !== null && candidate.source !== win)
      return false
    if (candidate.window !== undefined && candidate.window !== null && candidate.window !== win)
      return false
    if (candidate.document !== undefined && candidate.document !== null && candidate.document !== doc)
      return false
    if (candidate.ownerDocument !== undefined && candidate.ownerDocument !== null && candidate.ownerDocument !== doc)
      return false
    return true
  }

  async function readNativeHandles(): Promise<Map<string, ModelContextToolHandle>> {
    const handles = new Map<string, ModelContextToolHandle>()
    const mc = docHost.modelContext ?? navHost?.modelContext
    if (mc?.getTools) {
      try {
        const list = await mc.getTools()
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item?.name && isHandleOwnedByCurrentDocument(item))
              handles.set(item.name, item)
          }
        }
      }
      catch {
        // Fall through to legacy testing API or tapped registry
      }
    }
    return handles
  }

  async function readTestingTools(): Promise<Map<string, SerializableTool>> {
    const result = new Map<string, SerializableTool>()
    const testingApi = getTestingApi()
    if (!testingApi)
      return result

    const fetcher = testingApi.listTools ?? testingApi.getTools
    if (!fetcher)
      return result

    try {
      const list = await fetcher.call(testingApi)
      if (Array.isArray(list)) {
        for (const item of list) {
          if (!item?.name)
            continue
          result.set(item.name, {
            name: item.name,
            description: item.description?.trim() ?? '',
            inputSchema: normalizeSchema(item.inputSchema),
            annotations: item.annotations
              ? (safeSerialize(item.annotations) as SerializableTool['annotations'])
              : undefined,
            source: 'native-imperative',
          })
        }
      }
    }
    catch {
      // Fall back to tapped registry when testing API fails
    }

    return result
  }

  async function collectTools(): Promise<SerializableTool[]> {
    const byName = new Map<string, SerializableTool>()

    if (mode === 'native') {
      const nativeHandles = await readNativeHandles()
      for (const [name, handle] of nativeHandles.entries()) {
        byName.set(name, {
          name,
          description: handle.description?.trim() ?? '',
          inputSchema: normalizeSchema(handle.inputSchema),
          annotations: handle.annotations
            ? (safeSerialize(handle.annotations) as SerializableTool['annotations'])
            : undefined,
          source: 'native-imperative',
        })
      }

      const testingTools = await readTestingTools()
      for (const [name, meta] of testingTools.entries()) {
        if (!byName.has(name))
          byName.set(name, meta)
      }
    }

    for (const [name, entry] of registry.entries()) {
      if (!byName.has(name))
        byName.set(name, entry.meta)
    }

    for (const formTool of scanDeclarativeFormTools(doc)) {
      if (!byName.has(formTool.name))
        byName.set(formTool.name, formTool)
    }

    return Array.from(byName.values())
  }

  async function buildSnapshot(): Promise<TabToolsSnapshot> {
    let origin = ''
    let url = ''
    try {
      origin = win.location?.origin ?? ''
      url = win.location?.href ?? ''
    }
    catch {
      origin = ''
      url = ''
    }

    return {
      origin,
      url,
      title: doc.title ?? '',
      mode,
      tools: await collectTools(),
      updatedAt: Date.now(),
    }
  }

  function postToBridge(message: MainToBridgeMessage): void {
    try {
      win.postMessage(message, getTargetOrigin(win))
    }
    catch {
      // Ignore postMessage errors during teardown
    }
  }

  function syncNow(): void {
    void buildSnapshot().then((snapshot) => {
      postToBridge({
        channel: PROTOCOL_CHANNEL,
        direction: 'main-to-bridge',
        type: 'TOOLS_SNAPSHOT',
        snapshot,
      })
    })
  }

  function scheduleSync(): void {
    if (syncTimer !== undefined)
      clearTimeout(syncTimer)
    syncTimer = setTimeout(() => {
      syncTimer = undefined
      syncNow()
    }, 50)
  }

  function wrapNativeMethod<K extends WrappedMethodRestore['key']>(
    target: ModelContextApi,
    key: K,
    buildWrapper: (original: NonNullable<ModelContextApi[K]>) => NonNullable<ModelContextApi[K]>,
  ): void {
    const original = target[key]
    if (typeof original !== 'function')
      return
    if ((original as unknown as { [WRAPPED_FN_SYMBOL]?: boolean })[WRAPPED_FN_SYMBOL])
      return

    const wrapped = buildWrapper(original as NonNullable<ModelContextApi[K]>)
    ;(wrapped as unknown as { [WRAPPED_FN_SYMBOL]?: boolean })[WRAPPED_FN_SYMBOL] = true
    restoredMethods.push({ target, key, original })
    target[key] = wrapped as ModelContextApi[K]
  }

  function wrapNativeContext(target: ModelContextApi): void {
    wrapNativeMethod(target, 'registerTool', (originalRegister) => {
      return function (this: unknown, tool, options) {
        const res = originalRegister.call(this ?? target, tool, options)
        const commit = (): void => {
          if (tool?.name && !options?.signal?.aborted) {
            recordEntry(tool, options)
            scheduleSync()
          }
        }
        if (isThenable(res)) {
          return Promise.resolve(res).then((resolved) => {
            commit()
            return resolved
          })
        }
        commit()
        return res
      }
    })

    wrapNativeMethod(target, 'unregisterTool', (originalUnregister) => {
      return function (this: unknown, name) {
        const res = originalUnregister.call(this ?? target, name)
        const commit = (): void => {
          removeEntry(name)
          scheduleSync()
        }
        if (isThenable(res)) {
          return Promise.resolve(res).then((resolved) => {
            commit()
            return resolved
          })
        }
        commit()
        return res
      }
    })

    wrapNativeMethod(target, 'provideContext', (originalProvide) => {
      return function (this: unknown, context) {
        const res = originalProvide.call(this ?? target, context)
        const commit = (): void => {
          for (const key of Array.from(registry.keys()))
            removeEntry(key)
          for (const tool of context?.tools ?? []) {
            if (tool?.name)
              recordEntry(tool)
          }
          scheduleSync()
        }
        if (isThenable(res)) {
          return Promise.resolve(res).then((resolved) => {
            commit()
            return resolved
          })
        }
        commit()
        return res
      }
    })

    wrapNativeMethod(target, 'clearContext', (originalClear) => {
      return function (this: unknown) {
        const res = originalClear.call(this ?? target)
        const commit = (): void => {
          for (const key of Array.from(registry.keys()))
            removeEntry(key)
          scheduleSync()
        }
        if (isThenable(res)) {
          return Promise.resolve(res).then((resolved) => {
            commit()
            return resolved
          })
        }
        commit()
        return res
      }
    })
  }

  let installedPolyfill: ModelContextApi | undefined
  let polyfillInstalledOnDoc = false
  let polyfillInstalledOnNav = false

  if (hasNative) {
    if (nativeDocMc)
      wrapNativeContext(nativeDocMc)
    if (nativeNavMc && nativeNavMc !== nativeDocMc)
      wrapNativeContext(nativeNavMc)

    const nativeTarget = nativeDocMc ?? nativeNavMc
    if (nativeTarget?.addEventListener) {
      const onToolChange = (): void => scheduleSync()
      nativeTarget.addEventListener('toolchange', onToolChange)
      removeNativeToolChangeListener = () => nativeTarget.removeEventListener?.('toolchange', onToolChange)
    }
    else {
      const testingApi = getTestingApi()
      if (testingApi?.registerToolsChangedCallback) {
        try {
          testingApi.registerToolsChangedCallback(() => scheduleSync())
        }
        catch {
          // Ignore if legacy callback registration fails
        }
      }
    }
  }
  else {
    installedPolyfill = {
      async registerTool(tool: WebMcpToolDefinition, options?: WebMcpRegisterOptions) {
        if (!tool || typeof tool.name !== 'string' || !tool.name.trim())
          throw new TypeError('WebMCP tool must define a non-empty string "name"')
        if (typeof tool.execute !== 'function')
          throw new TypeError(`WebMCP tool "${tool.name}" must define an "execute" function`)

        if (options?.signal?.aborted) {
          throw options.signal.reason instanceof Error
            ? options.signal.reason
            : new DOMException('Tool registration was aborted', 'AbortError')
        }

        if (registry.has(tool.name))
          throw new DOMException(`Tool "${tool.name}" is already registered`, 'InvalidStateError')

        recordEntry(tool, options)
        emitPolyfillToolChange()
        scheduleSync()
      },
      async unregisterTool(name: string) {
        removeEntry(name)
        emitPolyfillToolChange()
        scheduleSync()
      },
      getTools(): ModelContextToolHandle[] {
        return Array.from(registry.values()).map(entry => ({
          name: entry.meta.name,
          description: entry.meta.description,
          inputSchema: entry.meta.inputSchema,
          annotations: entry.meta.annotations,
        }))
      },
      async executeTool(toolOrName: ModelContextToolHandle | string, args?: Record<string, unknown>) {
        const targetName = typeof toolOrName === 'string'
          ? toolOrName
          : toolOrName?.name
        if (!targetName)
          throw new TypeError('Tool handle or name is required')
        const entry = registry.get(targetName)
        if (!entry)
          throw new DOMException(`Tool "${targetName}" is not registered`, 'NotFoundError')
        return await entry.tool.execute(args ?? {})
      },
      addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
        let set = polyfillListeners.get(type)
        if (!set) {
          set = new Set()
          polyfillListeners.set(type, set)
        }
        set.add(listener)
      },
      removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
        polyfillListeners.get(type)?.delete(listener)
      },
    }

    try {
      Object.defineProperty(docHost, 'modelContext', {
        configurable: true,
        writable: true,
        value: installedPolyfill,
      })
      polyfillInstalledOnDoc = true
    }
    catch {
      // Host made document.modelContext non-configurable
    }

    if (navHost && !navHost.modelContext) {
      try {
        Object.defineProperty(navHost, 'modelContext', {
          configurable: true,
          writable: true,
          value: installedPolyfill,
        })
        polyfillInstalledOnNav = true
      }
      catch {
        // Host made navigator.modelContext non-configurable
      }
    }
  }

  async function executeTool(toolName: string, args: Record<string, unknown>): Promise<ToolExecutionResponse> {
    const start = performance.now()
    try {
      const normalizedArgs = args ?? {}
      let rawResult: unknown

      if (mode === 'native') {
        const mc = docHost.modelContext ?? navHost?.modelContext
        const nativeHandles = await readNativeHandles()
        const nativeHandle = nativeHandles.get(toolName)

        if (nativeHandle && mc?.executeTool) {
          try {
            rawResult = await mc.executeTool(nativeHandle, normalizedArgs)
          }
          catch (err) {
            // Pre-155 builds may coerce the args object to "[object Object]" and throw SyntaxError/TypeError expecting JSON text
            if (err instanceof TypeError || err instanceof SyntaxError) {
              rawResult = parseTestingResult(
                await mc.executeTool(
                  nativeHandle,
                  JSON.stringify(normalizedArgs) as unknown as Record<string, unknown>,
                ),
              )
            }
            else {
              throw err
            }
          }
        }
        else {
          const testingApi = getTestingApi()
          const testingTools = await readTestingTools()
          if (testingTools.has(toolName) && testingApi?.executeTool) {
            rawResult = parseTestingResult(await testingApi.executeTool(toolName, JSON.stringify(normalizedArgs)))
          }
          else if (registry.has(toolName)) {
            if (testingApi?.executeTool)
              rawResult = parseTestingResult(await testingApi.executeTool(toolName, JSON.stringify(normalizedArgs)))
            else
              rawResult = await registry.get(toolName)!.tool.execute(normalizedArgs)
          }
          else {
            rawResult = await executeDeclarativeFormTool(doc, toolName, normalizedArgs)
          }
        }
      }
      else {
        const entry = registry.get(toolName)
        if (entry)
          rawResult = await entry.tool.execute(normalizedArgs)
        else
          rawResult = await executeDeclarativeFormTool(doc, toolName, normalizedArgs)
      }

      return {
        ok: true,
        result: safeSerialize(rawResult),
        durationMs: Math.round((performance.now() - start) * 100) / 100,
        executedAt: Date.now(),
      }
    }
    catch (err) {
      const message = err instanceof Error
        ? err.message
        : String(err)
      return {
        ok: false,
        error: message,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
        executedAt: Date.now(),
      }
    }
  }

  function onMessage(event: MessageEvent): void {
    if (event.source !== win)
      return

    const expectedOrigin = getExpectedEventOrigin(win)
    if (expectedOrigin !== null && event.origin !== expectedOrigin)
      return

    const data = event.data as Partial<BridgeToMainMessage> | undefined
    if (!data || typeof data !== 'object' || data.channel !== PROTOCOL_CHANNEL || data.direction !== 'bridge-to-main')
      return

    if (typeof data.requestId !== 'string' || !data.requestId)
      return

    if (data.type === 'GET_TOOLS') {
      void buildSnapshot().then((snapshot) => {
        postToBridge({
          channel: PROTOCOL_CHANNEL,
          direction: 'main-to-bridge',
          type: 'TOOLS_SNAPSHOT',
          requestId: data.requestId,
          snapshot,
        })
      })
      return
    }

    if (data.type === 'EXECUTE_TOOL' && isValidToolName(data.toolName)) {
      const safeArgs = data.args && typeof data.args === 'object' && !Array.isArray(data.args)
        ? data.args
        : {}
      void executeTool(data.toolName, safeArgs).then((execution) => {
        postToBridge({
          channel: PROTOCOL_CHANNEL,
          direction: 'main-to-bridge',
          type: 'EXECUTE_RESULT',
          requestId: data.requestId,
          execution,
        })
      })
    }
  }

  win.addEventListener('message', onMessage)

  const onDomReady = (): void => {
    syncNow()
  }

  if (doc.readyState === 'loading')
    doc.addEventListener('DOMContentLoaded', onDomReady, { once: true })
  else
    scheduleSync()

  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver((mutations) => {
      const relevant = mutations.some((m) => {
        if (m.type === 'attributes')
          return true
        for (const node of m.addedNodes) {
          if (node instanceof Element && (node.matches('form[toolname]') || node.querySelector('form[toolname], input, select, textarea')))
            return true
        }
        for (const node of m.removedNodes) {
          if (node instanceof Element && (node.matches('form[toolname]') || node.querySelector('form[toolname], input, select, textarea')))
            return true
        }
        return false
      })
      if (relevant)
        scheduleSync()
    })

    const targetNode = doc.documentElement ?? doc
    observer.observe(targetNode, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        'toolname',
        'tooldescription',
        'toolautosubmit',
        'name',
        'type',
        'required',
        'disabled',
      ],
    })
  }

  const teardown = (): void => {
    if (syncTimer !== undefined) {
      clearTimeout(syncTimer)
      syncTimer = undefined
    }
    win.removeEventListener('message', onMessage)
    doc.removeEventListener('DOMContentLoaded', onDomReady)
    observer?.disconnect()
    removeNativeToolChangeListener?.()
    polyfillListeners.clear()

    for (const restore of restoredMethods) {
      try {
        restore.target[restore.key] = restore.original as never
      }
      catch {
        // Ignore read-only property errors during teardown
      }
    }
    restoredMethods.length = 0

    for (const key of Array.from(registry.keys()))
      removeEntry(key)

    if (polyfillInstalledOnDoc && docHost.modelContext === installedPolyfill)
      delete docHost.modelContext
    if (polyfillInstalledOnNav && navHost && navHost.modelContext === installedPolyfill)
      delete navHost.modelContext

    delete guardedDoc[RUNTIME_GUARD_SYMBOL]
  }

  guardedDoc[RUNTIME_GUARD_SYMBOL] = teardown
  return teardown
}
