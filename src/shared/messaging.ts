import type { TabToolsSnapshot, ToolExecutionResponse } from '~/features/webmcp/types'
import { defineExtensionMessaging } from '@webext-core/messaging'

/**
 * Payload sent from UI to background to execute a tool in a verified tab/document.
 */
export interface ExecuteToolOnTabRequest {
  tabId: number
  expectedDocumentToken: string
  expectedOrigin: string
  toolName: string
  args: Record<string, unknown>
  presetLabel?: string
}

export interface SyncTabToolsPayload {
  snapshot: TabToolsSnapshot
  silent?: boolean
}

/**
 * Typed extension-wide messaging protocol connecting content bridges, background worker, and UI views.
 */
export interface WebMcpProtocolMap {
  /** Report updated WebMCP tools snapshot from a tab's bridge content script to background. */
  syncTabTools: (data: SyncTabToolsPayload) => void
  /** Request live WebMCP tools snapshot from a specific tab's bridge content script. */
  getPageTools: () => TabToolsSnapshot
  /** Invoke a WebMCP tool in a specific tab's matching document and return its serialized execution result. */
  executePageTool: (data: {
    toolName: string
    args: Record<string, unknown>
    expectedDocumentToken: string
  }) => ToolExecutionResponse
  /** Execute a tool via background so execution logs persist even if the Popup closes mid-flight. */
  executeToolOnTab: (data: ExecuteToolOnTabRequest) => ToolExecutionResponse
  /** Read the cached tools snapshot stored by the background worker for a tab. */
  getCachedTabTools: (data: { tabId: number }) => TabToolsSnapshot | null
}

/**
 * Runtime broadcast message type emitted by background when a tab's tools snapshot updates.
 */
export const TAB_TOOLS_UPDATED_EVENT = 'YOUR_POPUP_TAB_UPDATED'

export interface TabToolsUpdatedBroadcast {
  type: typeof TAB_TOOLS_UPDATED_EVENT
  tabId: number
}

export const { sendMessage, onMessage } = defineExtensionMessaging<WebMcpProtocolMap>()
