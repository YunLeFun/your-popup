import type { SerializableTool, TabToolsSnapshot, ToolExecutionResponse, WebMcpRuntimeMode } from '~/features/webmcp/types'
import type { TabToolsUpdatedBroadcast } from '~/shared/messaging'
import { computed, onMounted, onScopeDispose, ref, toRaw } from 'vue'
import { safeSerialize } from '~/features/webmcp/schema'
import { sendMessage, TAB_TOOLS_UPDATED_EVENT } from '~/shared/messaging'

export interface LastRunState {
  toolName: string
  presetLabel?: string
  response: ToolExecutionResponse
}

const RESTRICTED_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'edge://',
  'about:',
  'devtools://',
  'moz-extension://',
  'view-source:',
]

const RESTRICTED_HOSTS = new Set([
  'chromewebstore.google.com',
  'chrome.google.com',
  'addons.mozilla.org',
])

function isRestrictedUrl(url?: string): boolean {
  if (!url)
    return true
  if (RESTRICTED_PREFIXES.some(prefix => url.startsWith(prefix)))
    return true
  try {
    const parsed = new URL(url)
    return RESTRICTED_HOSTS.has(parsed.hostname)
  }
  catch {
    return true
  }
}

function getOriginFromUrl(url?: string): string {
  if (!url)
    return ''
  try {
    const parsed = new URL(url)
    return parsed.origin === 'null'
      ? url
      : parsed.origin
  }
  catch {
    return ''
  }
}

/**
 * Reactive composable that tracks the active browser tab's WebMCP tools and executes them
 * strictly bound to the inspected document token and verified tab origin.
 */
export function useActiveTabTools() {
  const tabId = ref<number | undefined>()
  const windowId = ref<number | undefined>()
  const documentToken = ref('')
  const url = ref('')
  const origin = ref('')
  const title = ref('')
  const mode = ref<WebMcpRuntimeMode>('polyfill')
  const tools = ref<SerializableTool[]>([])
  const loading = ref(true)
  const runningTool = ref<string | null>(null)
  const lastRun = ref<LastRunState | null>(null)
  const lastResultsByTool = ref<Record<string, ToolExecutionResponse>>({})
  const errorMessage = ref('')

  let refreshSeq = 0

  const isUnsupported = computed(() => mode.value === 'unsupported')

  function applySnapshot(snapshot: TabToolsSnapshot, authoritativeOrigin: string): void {
    origin.value = authoritativeOrigin
    documentToken.value = snapshot.documentToken ?? ''
    if (snapshot.url)
      url.value = snapshot.url
    if (snapshot.title)
      title.value = snapshot.title
    mode.value = snapshot.mode
    tools.value = snapshot.tools
    errorMessage.value = ''
  }

  function clearTargetState(nextMode: WebMcpRuntimeMode = 'unsupported'): void {
    documentToken.value = ''
    mode.value = nextMode
    tools.value = []
    lastRun.value = null
    lastResultsByTool.value = {}
  }

  async function refresh(): Promise<void> {
    const currentSeq = ++refreshSeq
    loading.value = true
    errorMessage.value = ''

    try {
      const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true })
      if (currentSeq !== refreshSeq)
        return

      if (!activeTab?.id) {
        tabId.value = undefined
        windowId.value = undefined
        origin.value = ''
        url.value = ''
        title.value = ''
        clearTargetState('unsupported')
        return
      }

      const nextOrigin = getOriginFromUrl(activeTab.url)
      if (activeTab.id !== tabId.value || nextOrigin !== origin.value) {
        // Clear stale tools, results, and document state immediately when switching tabs or origins
        clearTargetState('polyfill')
      }

      tabId.value = activeTab.id
      windowId.value = activeTab.windowId
      url.value = activeTab.url ?? ''
      origin.value = nextOrigin
      title.value = activeTab.title ?? ''

      if (isRestrictedUrl(activeTab.url) || !nextOrigin) {
        clearTargetState('unsupported')
        return
      }

      try {
        const snapshot = await sendMessage('getPageTools', undefined, { tabId: activeTab.id, frameId: 0 })
        if (currentSeq !== refreshSeq)
          return

        if (snapshot.origin && snapshot.origin !== nextOrigin) {
          clearTargetState('unsupported')
          errorMessage.value = 'Page origin mismatch detected.'
          return
        }

        applySnapshot(snapshot, nextOrigin)
      }
      catch {
        if (currentSeq !== refreshSeq)
          return
        const cached = await sendMessage('getCachedTabTools', { tabId: activeTab.id }).catch(() => null)
        if (currentSeq !== refreshSeq)
          return

        if (cached && (!cached.origin || cached.origin === nextOrigin)) {
          applySnapshot(cached, nextOrigin)
        }
        else {
          clearTargetState('unsupported')
          errorMessage.value = 'Unable to reach page script. Try refreshing the page.'
        }
      }
    }
    catch (err) {
      if (currentSeq !== refreshSeq)
        return
      errorMessage.value = err instanceof Error
        ? err.message
        : String(err)
    }
    finally {
      if (currentSeq === refreshSeq)
        loading.value = false
    }
  }

  async function runTool(
    toolName: string,
    args: Record<string, unknown> = {},
    presetLabel?: string,
  ): Promise<ToolExecutionResponse> {
    const targetTabId = tabId.value
    const targetDocToken = documentToken.value
    const targetOrigin = origin.value

    if (targetTabId === undefined || !targetDocToken || !targetOrigin) {
      return {
        ok: false,
        error: 'Target document is loading or unavailable. Refresh and try again.',
        durationMs: 0,
        executedAt: Date.now(),
      }
    }

    // Strip Vue reactive proxies before structured cloning across extension messaging (required on Firefox)
    const plainArgs = (safeSerialize(toRaw(args)) as Record<string, unknown>) ?? {}

    runningTool.value = toolName
    try {
      const response = await sendMessage('executeToolOnTab', {
        tabId: targetTabId,
        expectedDocumentToken: targetDocToken,
        expectedOrigin: targetOrigin,
        toolName,
        args: plainArgs,
        presetLabel,
      })

      // Only update UI state if we are still inspecting the same document
      if (tabId.value === targetTabId && documentToken.value === targetDocToken) {
        lastRun.value = { toolName, presetLabel, response }
        lastResultsByTool.value = {
          ...lastResultsByTool.value,
          [toolName]: response,
        }
      }

      return response
    }
    catch (err) {
      const response: ToolExecutionResponse = {
        ok: false,
        error: err instanceof Error
          ? err.message
          : String(err),
        durationMs: 0,
        executedAt: Date.now(),
      }
      if (tabId.value === targetTabId && documentToken.value === targetDocToken) {
        lastRun.value = { toolName, presetLabel, response }
        lastResultsByTool.value = {
          ...lastResultsByTool.value,
          [toolName]: response,
        }
      }
      return response
    }
    finally {
      runningTool.value = null
    }
  }

  function onTabActivated(info: { tabId: number, windowId: number }): void {
    if (windowId.value === undefined || info.windowId === windowId.value)
      void refresh()
  }

  function onTabUpdated(updatedTabId: number, changeInfo: { status?: string }): void {
    if (updatedTabId === tabId.value && changeInfo.status === 'loading') {
      clearTargetState('polyfill')
      return
    }
    if (updatedTabId === tabId.value && changeInfo.status === 'complete')
      void refresh()
  }

  function onRuntimeMessage(message: unknown): void {
    const payload = message as Partial<TabToolsUpdatedBroadcast> | undefined
    if (payload?.type === TAB_TOOLS_UPDATED_EVENT && payload.tabId === tabId.value)
      void refresh()
  }

  onMounted(() => {
    void refresh()
    browser.tabs.onActivated.addListener(onTabActivated)
    browser.tabs.onUpdated.addListener(onTabUpdated)
    browser.runtime.onMessage.addListener(onRuntimeMessage)
  })

  onScopeDispose(() => {
    browser.tabs.onActivated.removeListener(onTabActivated)
    browser.tabs.onUpdated.removeListener(onTabUpdated)
    browser.runtime.onMessage.removeListener(onRuntimeMessage)
  })

  return {
    tabId,
    windowId,
    documentToken,
    url,
    origin,
    title,
    mode,
    tools,
    loading,
    runningTool,
    lastRun,
    lastResultsByTool,
    errorMessage,
    isUnsupported,
    refresh,
    runTool,
  }
}
