/**
 * Shared protocol channel identifier used for Main World <-> Isolated Bridge communication.
 */
export const PROTOCOL_CHANNEL = 'your-popup:webmcp:v1'

/**
 * Origin of a discovered WebMCP tool.
 */
export type ToolSource = 'native-imperative' | 'polyfill-imperative' | 'declarative-form'

/**
 * Runtime mode detected on the current page.
 */
export type WebMcpRuntimeMode = 'native' | 'polyfill' | 'unsupported'

/**
 * JSON Schema property descriptor supported by WebMCP tool input schemas.
 */
export interface JsonSchemaProperty {
  type?: 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | string
  description?: string
  enum?: Array<string | number | boolean>
  default?: unknown
  minimum?: number
  maximum?: number
  items?: JsonSchemaProperty
  properties?: Record<string, JsonSchemaProperty>
  required?: string[]
}

/**
 * Root JSON Schema object describing a WebMCP tool's arguments.
 */
export interface JsonSchemaObject {
  type?: 'object' | string
  properties?: Record<string, JsonSchemaProperty>
  required?: string[]
  additionalProperties?: boolean
}

/**
 * Optional behavioral hints defined by the WebMCP specification.
 */
export interface WebMcpToolAnnotations {
  readOnlyHint?: boolean
  destructiveHint?: boolean
  idempotentHint?: boolean
  openWorldHint?: boolean
}

/**
 * Tool definition passed to `document.modelContext.registerTool()`.
 */
export interface WebMcpToolDefinition {
  name: string
  description?: string
  inputSchema?: JsonSchemaObject
  annotations?: WebMcpToolAnnotations
  execute: (args: Record<string, unknown>, client?: unknown) => unknown | Promise<unknown>
}

/**
 * Optional registration options supported by `registerTool()`.
 */
export interface WebMcpRegisterOptions {
  signal?: AbortSignal
}

/**
 * Tool handle object returned by Chromium's `document.modelContext.getTools()`.
 */
export interface ModelContextToolHandle {
  name: string
  description?: string
  inputSchema?: string | JsonSchemaObject
  annotations?: WebMcpToolAnnotations
}

/**
 * Browser `modelContext` interface exposed to web pages.
 */
export interface ModelContextApi {
  registerTool: (tool: WebMcpToolDefinition, options?: WebMcpRegisterOptions) => Promise<void> | void
  unregisterTool?: (name: string) => Promise<void> | void
  provideContext?: (context: { tools?: WebMcpToolDefinition[] }) => Promise<void> | void
  clearContext?: () => Promise<void> | void
  getTools?: () => ModelContextToolHandle[] | Promise<ModelContextToolHandle[]>
  executeTool?: (toolOrName: ModelContextToolHandle | string, args?: Record<string, unknown>) => unknown | Promise<unknown>
  addEventListener?: (type: string, listener: EventListenerOrEventListenerObject) => void
  removeEventListener?: (type: string, listener: EventListenerOrEventListenerObject) => void
}

/**
 * Experimental testing API exposed by Chromium (`listTools` in legacy Blink builds).
 */
export interface ModelContextTestingToolInfo {
  name: string
  description?: string
  inputSchema?: string | JsonSchemaObject
  annotations?: WebMcpToolAnnotations
}

/**
 * Browser `modelContextTesting` interface used by legacy Chromium builds.
 */
export interface ModelContextTestingApi {
  listTools?: () => ModelContextTestingToolInfo[] | Promise<ModelContextTestingToolInfo[]>
  getTools?: () => ModelContextTestingToolInfo[] | Promise<ModelContextTestingToolInfo[]>
  executeTool?: (name: string, inputArgsJson?: string) => Promise<unknown> | unknown
  registerToolsChangedCallback?: (cb: () => void) => void
}

/**
 * Structured-cloneable tool metadata sent across extension contexts.
 */
export interface SerializableTool {
  name: string
  description: string
  inputSchema?: JsonSchemaObject
  annotations?: WebMcpToolAnnotations
  source: ToolSource
  autoSubmit?: boolean
}

/**
 * Snapshot of all WebMCP tools detected on a single document.
 */
export interface TabToolsSnapshot {
  tabId?: number
  documentToken?: string
  origin: string
  url: string
  title: string
  mode: WebMcpRuntimeMode
  tools: SerializableTool[]
  updatedAt: number
}

/**
 * Result returned after invoking a WebMCP tool.
 */
export interface ToolExecutionResponse {
  ok: boolean
  result?: unknown
  error?: string
  uncertainOutcome?: boolean
  durationMs: number
  executedAt: number
}

/**
 * Message posted from the Main World runtime to the Isolated Bridge content script.
 */
export interface MainToBridgeMessage {
  channel: typeof PROTOCOL_CHANNEL
  direction: 'main-to-bridge'
  type: 'TOOLS_SNAPSHOT' | 'EXECUTE_RESULT'
  requestId?: string
  snapshot?: TabToolsSnapshot
  execution?: ToolExecutionResponse
}

/**
 * Message posted from the Isolated Bridge content script to the Main World runtime.
 */
export interface BridgeToMainMessage {
  channel: typeof PROTOCOL_CHANNEL
  direction: 'bridge-to-main'
  type: 'GET_TOOLS' | 'EXECUTE_TOOL'
  requestId: string
  toolName?: string
  args?: Record<string, unknown>
}
