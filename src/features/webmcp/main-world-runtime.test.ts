import type { MainToBridgeMessage, ModelContextApi, ModelContextTestingApi, ModelContextToolHandle } from './types'
import { Window } from 'happy-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installWebMcpRuntime } from './main-world-runtime'
import { PROTOCOL_CHANNEL } from './types'

async function postBridgeRequest(win: globalThis.Window, payload: Record<string, unknown>): Promise<MainToBridgeMessage> {
  return await new Promise((resolve) => {
    const listener = (event: MessageEvent): void => {
      const data = event.data as MainToBridgeMessage | undefined
      if (data?.channel === PROTOCOL_CHANNEL && data.direction === 'main-to-bridge' && data.requestId === payload.requestId) {
        win.removeEventListener('message', listener)
        resolve(data)
      }
    }
    win.addEventListener('message', listener)
    win.postMessage({
      channel: PROTOCOL_CHANNEL,
      direction: 'bridge-to-main',
      ...payload,
    }, '*')
  })
}

describe('main-world WebMCP runtime', () => {
  let testWindow: Window | undefined
  let teardown: (() => void) | undefined

  afterEach(async () => {
    teardown?.()
    teardown = undefined
    if (testWindow) {
      await testWindow.happyDOM.close()
      testWindow = undefined
    }
  })

  it('installs polyfill mode supporting registerTool, getTools, executeTool, toolchange, AbortSignal, and postMessage', async () => {
    testWindow = new Window({ url: 'http://localhost:5173/' })
    const win = testWindow as unknown as globalThis.Window
    const doc = testWindow.document as unknown as Document

    teardown = installWebMcpRuntime(win, doc)

    const docMc = (doc as unknown as { modelContext: ModelContextApi }).modelContext
    const navMc = (win.navigator as unknown as { modelContext: ModelContextApi }).modelContext
    expect(docMc).toBeDefined()
    expect(navMc).toBe(docMc)

    const onToolChange = vi.fn()
    docMc.addEventListener?.('toolchange', onToolChange)

    const controller = new AbortController()
    await docMc.registerTool({
      name: 'greet',
      description: 'Greet user',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
      execute: ({ name }) => `Hello, ${String(name)}!`,
    }, { signal: controller.signal })

    expect(onToolChange).toHaveBeenCalledTimes(1)
    expect((await docMc.getTools?.())?.map(t => t.name)).toEqual(['greet'])
    expect(await docMc.executeTool?.('greet', { name: 'Direct' })).toBe('Hello, Direct!')

    await expect(docMc.registerTool({
      name: 'greet',
      execute: () => 'dup',
    })).rejects.toThrow(/already registered/i)

    const snapshotMsg = await postBridgeRequest(win, { type: 'GET_TOOLS', requestId: 'req-1' })
    expect(snapshotMsg.snapshot?.origin).toBe('http://localhost:5173')
    expect(snapshotMsg.snapshot?.mode).toBe('polyfill')
    expect(snapshotMsg.snapshot?.tools.map(t => t.name)).toEqual(['greet'])

    const execMsg = await postBridgeRequest(win, {
      type: 'EXECUTE_TOOL',
      requestId: 'req-2',
      toolName: 'greet',
      args: { name: 'WebMCP' },
    })
    expect(execMsg.execution?.ok).toBe(true)
    expect(execMsg.execution?.result).toBe('Hello, WebMCP!')

    controller.abort()
    expect(onToolChange).toHaveBeenCalledTimes(2)
    docMc.removeEventListener?.('toolchange', onToolChange)

    const afterAbortMsg = await postBridgeRequest(win, { type: 'GET_TOOLS', requestId: 'req-3' })
    expect(afterAbortMsg.snapshot?.tools).toEqual([])
  })

  it('coexists with modern native document.modelContext (getTools + executeTool handle + toolchange) and restores wrappers on teardown', async () => {
    testWindow = new Window({ url: 'http://localhost:5173/' })
    const win = testWindow as unknown as globalThis.Window
    const doc = testWindow.document as unknown as Document

    const toolHandle: ModelContextToolHandle = {
      name: 'pre_existing_native_tool',
      description: 'Registered before runtime installed',
      inputSchema: {
        type: 'object',
        properties: {
          n: { type: 'number' },
        },
      },
    }
    const iframeHandle = {
      name: 'iframe_only_tool',
      description: 'From same-origin iframe',
      window: {} as unknown,
    } as ModelContextToolHandle
    const chrome160IframeCollision = {
      name: 'pre_existing_native_tool',
      description: 'Same-name iframe tool in Chrome 160+',
      source: {} as unknown,
    } as ModelContextToolHandle
    const nativeListeners = new Set<EventListenerOrEventListenerObject>()
    const originalRegister = vi.fn(async () => {})
    const nativeExecuteTool = vi.fn(async (handle: ModelContextToolHandle | string, args?: Record<string, unknown>) => {
      return {
        handleName: typeof handle === 'string'
          ? handle
          : handle.name,
        args,
      }
    })

    const nativeContext: ModelContextApi = {
      registerTool: originalRegister,
      getTools: () => [toolHandle, iframeHandle, chrome160IframeCollision],
      executeTool: nativeExecuteTool,
      addEventListener(type, listener) {
        if (type === 'toolchange')
          nativeListeners.add(listener)
      },
      removeEventListener(type, listener) {
        if (type === 'toolchange')
          nativeListeners.delete(listener)
      },
    }

    Object.defineProperty(doc, 'modelContext', {
      configurable: true,
      writable: true,
      value: nativeContext,
    })

    doc.body.innerHTML = '<form toolname="quick_search" tooldescription="Quick search"><input name="q" /></form>'

    teardown = installWebMcpRuntime(win, doc)

    expect((doc as unknown as { modelContext: ModelContextApi }).modelContext).toBe(nativeContext)
    expect(nativeListeners.size).toBe(1)

    const snapshotMsg = await postBridgeRequest(win, { type: 'GET_TOOLS', requestId: 'req-modern-1' })
    expect(snapshotMsg.snapshot?.mode).toBe('native')
    expect(snapshotMsg.snapshot?.tools.map(t => t.name)).toEqual([
      'pre_existing_native_tool',
      'quick_search',
    ])

    const execMsg = await postBridgeRequest(win, {
      type: 'EXECUTE_TOOL',
      requestId: 'req-modern-2',
      toolName: 'pre_existing_native_tool',
      args: { n: 42 },
    })
    expect(nativeExecuteTool).toHaveBeenCalledWith(toolHandle, { n: 42 })
    expect(execMsg.execution?.ok).toBe(true)
    expect(execMsg.execution?.result).toEqual({
      handleName: 'pre_existing_native_tool',
      args: { n: 42 },
    })

    // Teardown must remove listener and restore original native methods
    teardown()
    teardown = undefined
    expect(nativeListeners.size).toBe(0)
    expect(nativeContext.registerTool).toBe(originalRegister)
  })

  it('supports legacy modelContextTesting.listTools() and rejects untrusted postMessage events', async () => {
    testWindow = new Window({ url: 'http://localhost:5173/' })
    const win = testWindow as unknown as globalThis.Window
    const doc = testWindow.document as unknown as Document

    const nativeContext: ModelContextApi = {
      async registerTool() {},
    }
    const testingExecute = vi.fn(async (name: string, argsJson?: string) => {
      return JSON.stringify({
        delegated: true,
        name,
        args: JSON.parse(argsJson || '{}'),
      })
    })
    const legacyTesting: ModelContextTestingApi = {
      listTools: () => [
        {
          name: 'legacy_testing_tool',
          description: 'Exposed via listTools()',
          inputSchema: JSON.stringify({ type: 'object', properties: {} }),
        },
      ],
      executeTool: testingExecute,
    }

    Object.defineProperty(doc, 'modelContext', {
      configurable: true,
      writable: true,
      value: nativeContext,
    })
    Object.defineProperty(doc, 'modelContextTesting', {
      configurable: true,
      writable: true,
      value: legacyTesting,
    })

    teardown = installWebMcpRuntime(win, doc)

    const snapshotMsg = await postBridgeRequest(win, { type: 'GET_TOOLS', requestId: 'req-legacy-1' })
    expect(snapshotMsg.snapshot?.tools.map(t => t.name)).toEqual(['legacy_testing_tool'])

    const execMsg = await postBridgeRequest(win, {
      type: 'EXECUTE_TOOL',
      requestId: 'req-legacy-2',
      toolName: 'legacy_testing_tool',
      args: { flag: true },
    })
    expect(testingExecute).toHaveBeenCalledWith('legacy_testing_tool', '{"flag":true}')
    expect(execMsg.execution?.ok).toBe(true)

    // Wrong origin postMessage must be ignored
    const replies: MessageEvent[] = []
    const spy = (e: MessageEvent): void => {
      const data = e.data as MainToBridgeMessage | undefined
      if (data?.direction === 'main-to-bridge' && data?.requestId === 'evil-req')
        replies.push(e)
    }
    win.addEventListener('message', spy)
    win.dispatchEvent(new testWindow.MessageEvent('message', {
      data: {
        channel: PROTOCOL_CHANNEL,
        direction: 'bridge-to-main',
        type: 'GET_TOOLS',
        requestId: 'evil-req',
      },
      origin: 'https://evil.example',
      source: testWindow,
    }) as unknown as Event)
    await new Promise(resolve => setTimeout(resolve, 20))
    win.removeEventListener('message', spy)
    expect(replies).toHaveLength(0)
  })
})
