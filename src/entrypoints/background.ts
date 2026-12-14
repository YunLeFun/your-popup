import type { TabToolsSnapshot, ToolExecutionResponse } from '~/features/webmcp/types'
import { appendExecutionLog } from '~/features/logs/storage'
import { safeSerialize } from '~/features/webmcp/schema'
import { onMessage, sendMessage, TAB_TOOLS_UPDATED_EVENT } from '~/shared/messaging'

const SESSION_KEY_PREFIX = 'webmcp-tab-snapshot:'
const memorySnapshots = new Map<number, TabToolsSnapshot>()

function getSessionKey(tabId: number): string {
  return `${SESSION_KEY_PREFIX}${tabId}`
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

function getActionBadgeApi() {
  const legacy = (browser as unknown as { browserAction?: typeof browser.action }).browserAction
  return browser.action ?? legacy
}

function getSessionStorageApi() {
  return (browser.storage as unknown as {
    session?: {
      get: (key: string) => Promise<Record<string, unknown>>
      set: (items: Record<string, unknown>) => Promise<void>
      remove: (keys: string | string[]) => Promise<void>
    }
  }).session
}

async function saveTabSnapshot(tabId: number, snapshot: TabToolsSnapshot): Promise<void> {
  memorySnapshots.set(tabId, snapshot)
  const storageApi = getSessionStorageApi()
  if (!storageApi)
    return
  try {
    await storageApi.set({ [getSessionKey(tabId)]: snapshot })
  }
  catch {
    // Ignore session quota or unsupported MV2 errors
  }
}

async function getTabSnapshot(tabId: number): Promise<TabToolsSnapshot | null> {
  const mem = memorySnapshots.get(tabId)
  if (mem)
    return mem
  const storageApi = getSessionStorageApi()
  if (!storageApi)
    return null
  try {
    const key = getSessionKey(tabId)
    const data = await storageApi.get(key)
    const item = data?.[key]
    return item && typeof item === 'object'
      ? (item as TabToolsSnapshot)
      : null
  }
  catch {
    return null
  }
}

async function deleteTabSnapshot(tabId: number): Promise<void> {
  memorySnapshots.delete(tabId)
  const storageApi = getSessionStorageApi()
  if (!storageApi)
    return
  try {
    await storageApi.remove(getSessionKey(tabId))
  }
  catch {
    // Ignore unsupported MV2 errors
  }
}

async function updateActionBadge(tabId: number, toolCount: number): Promise<void> {
  const badgeApi = getActionBadgeApi()
  if (!badgeApi)
    return
  try {
    await badgeApi.setBadgeText({
      tabId,
      text: toolCount > 0
        ? String(toolCount)
        : '',
    })
    if (toolCount > 0) {
      await badgeApi.setBadgeBackgroundColor({
        tabId,
        color: '#0f172a',
      })
      await badgeApi.setBadgeTextColor?.({
        tabId,
        color: '#ffffff',
      })
    }
  }
  catch {
    // Ignore errors for closed or restricted tabs
  }
}

export default defineBackground(() => {
  onMessage('syncTabTools', async ({ data, sender }) => {
    const tabId = sender.tab?.id
    if (tabId === undefined)
      return

    // Top frame only so subframe messages never overwrite main document tools
    if (sender.frameId !== undefined && sender.frameId !== 0)
      return

    const rawSnapshot = data.snapshot
    const authoritativeOrigin = getOriginFromUrl(sender.url ?? sender.tab?.url) || rawSnapshot.origin
    const snapshot: TabToolsSnapshot = {
      ...rawSnapshot,
      tabId,
      origin: authoritativeOrigin,
      url: sender.url ?? sender.tab?.url ?? rawSnapshot.url,
      title: sender.tab?.title ?? rawSnapshot.title,
    }

    await saveTabSnapshot(tabId, snapshot)
    void updateActionBadge(tabId, snapshot.tools.length)

    if (!data.silent) {
      void browser.runtime.sendMessage({
        type: TAB_TOOLS_UPDATED_EVENT,
        tabId,
      }).catch(() => {
        // No open popup/sidepanel listeners
      })
    }
  })

  onMessage('getCachedTabTools', async ({ data }) => {
    return await getTabSnapshot(data.tabId)
  })

  onMessage('executeToolOnTab', async ({ data }): Promise<ToolExecutionResponse> => {
    const plainArgs = (safeSerialize(data.args ?? {}) as Record<string, unknown>) ?? {}

    let tabOrigin = data.expectedOrigin
    try {
      const tab = await browser.tabs.get(data.tabId)
      tabOrigin = getOriginFromUrl(tab.url)
      if (!tabOrigin || tabOrigin !== data.expectedOrigin) {
        return {
          ok: false,
          error: 'Target tab origin changed before execution',
          durationMs: 0,
          executedAt: Date.now(),
        }
      }
    }
    catch {
      return {
        ok: false,
        error: 'Target tab is no longer available',
        durationMs: 0,
        executedAt: Date.now(),
      }
    }

    let response: ToolExecutionResponse
    try {
      response = await sendMessage(
        'executePageTool',
        {
          toolName: data.toolName,
          args: plainArgs,
          expectedDocumentToken: data.expectedDocumentToken,
        },
        { tabId: data.tabId, frameId: 0 },
      )
    }
    catch (err) {
      // Tab may have navigated or closed while the tool was already executing
      response = {
        ok: false,
        uncertainOutcome: true,
        error: err instanceof Error
          ? `${err.message} — the page action may still have completed before unloading.`
          : 'Document unloaded during execution — outcome unknown.',
        durationMs: 0,
        executedAt: Date.now(),
      }
    }

    // Keep history persistence independent so storage errors never override execution results
    try {
      await appendExecutionLog({
        origin: tabOrigin,
        toolName: data.toolName,
        presetLabel: data.presetLabel,
        args: plainArgs,
        ok: response.ok,
        result: response.result,
        error: response.error,
        durationMs: response.durationMs,
        executedAt: response.executedAt,
      })
    }
    catch {
      // Ignore storage persistence errors
    }

    return response
  })

  browser.tabs.onRemoved.addListener((tabId) => {
    void deleteTabSnapshot(tabId)
  })

  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading') {
      void deleteTabSnapshot(tabId)
      void updateActionBadge(tabId, 0)
    }
  })
})
