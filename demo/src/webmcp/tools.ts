import { reactive, ref } from 'vue'

export interface DemoUser {
  name: string
  role: 'admin' | 'editor' | 'viewer'
  isVip: boolean
  credits: number
}

export interface DemoItem {
  id: number
  title: string
  category: 'bug' | 'feature' | 'task'
}

export interface DemoActivity {
  id: number
  message: string
  time: string
}

interface DemoModelContext {
  registerTool: (tool: {
    name: string
    description?: string
    inputSchema?: Record<string, unknown>
    annotations?: Record<string, unknown>
    execute: (args: Record<string, unknown>) => unknown | Promise<unknown>
  }, options?: { signal?: AbortSignal }) => Promise<void> | void
}

export const demoState = reactive({
  darkCard: false,
  toastMessage: '',
  discountCode: '',
  searchResult: '',
  user: {
    name: 'YunYou',
    role: 'viewer',
    isVip: false,
    credits: 100,
  } as DemoUser,
  items: [
    { id: 1, title: 'Initialize WebMCP workspace', category: 'task' },
  ] as DemoItem[],
  activities: [] as DemoActivity[],
})

export const discountToolEnabled = ref(true)
export const modelContextDetected = ref(false)
export const registeredToolNames = ref<string[]>([])

let activitySeq = 1
let itemSeq = 2
let discountAbortController: AbortController | null = null

function pushActivity(message: string): void {
  demoState.activities.unshift({
    id: activitySeq++,
    message,
    time: new Date().toLocaleTimeString(),
  })
  if (demoState.activities.length > 20)
    demoState.activities.length = 20
}

function getModelContext(): DemoModelContext | undefined {
  const docMc = (document as unknown as { modelContext?: DemoModelContext }).modelContext
  const navMc = (navigator as unknown as { modelContext?: DemoModelContext }).modelContext
  return docMc ?? navMc
}

async function safeRegister(
  mc: DemoModelContext,
  tool: Parameters<DemoModelContext['registerTool']>[0],
  options?: { signal?: AbortSignal },
): Promise<void> {
  await mc.registerTool(tool, options)
  if (!registeredToolNames.value.includes(tool.name))
    registeredToolNames.value.push(tool.name)
}

export async function toggleDiscountTool(enable: boolean): Promise<void> {
  const mc = getModelContext()
  if (!mc)
    return

  if (enable) {
    if (discountAbortController)
      return
    discountAbortController = new AbortController()
    await safeRegister(mc, {
      name: 'apply_discount_code',
      description: 'Apply a promotional coupon code to the demo checkout',
      inputSchema: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Coupon code, e.g. WEBMCP2026' },
        },
        required: ['code'],
      },
      execute: (args) => {
        const code = String(args.code ?? '').trim().toUpperCase()
        demoState.discountCode = code
        pushActivity(`Applied discount code: ${code}`)
        return {
          content: [
            { type: 'text', text: `Applied coupon "${code}"` },
          ],
        }
      },
    }, { signal: discountAbortController.signal })
    discountToolEnabled.value = true
  }
  else {
    discountAbortController?.abort()
    discountAbortController = null
    registeredToolNames.value = registeredToolNames.value.filter(name => name !== 'apply_discount_code')
    discountToolEnabled.value = false
    pushActivity('Unregistered apply_discount_code via AbortSignal')
  }
}

export async function registerDemoWebMcpTools(): Promise<void> {
  const mc = getModelContext()
  modelContextDetected.value = Boolean(mc)
  if (!mc)
    return

  await safeRegister(mc, {
    name: 'toggle_theme',
    description: 'Toggle dark preview mode on the demo card',
    annotations: { idempotentHint: true },
    execute: () => {
      demoState.darkCard = !demoState.darkCard
      const mode = demoState.darkCard ? 'dark' : 'light'
      pushActivity(`Theme switched to ${mode}`)
      return {
        content: [
          { type: 'text', text: `Theme is now ${mode}` },
        ],
      }
    },
  })

  await safeRegister(mc, {
    name: 'trigger_toast',
    description: 'Show a live notification banner on the demo page',
    execute: () => {
      const msg = `Triggered from Your Popup at ${new Date().toLocaleTimeString()}`
      demoState.toastMessage = msg
      pushActivity(msg)
      return {
        content: [
          { type: 'text', text: msg },
        ],
      }
    },
  })

  await safeRegister(mc, {
    name: 'update_user_profile',
    description: 'Mock logged-in user role, VIP badge, and credits',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Display name' },
        role: {
          type: 'string',
          enum: ['admin', 'editor', 'viewer'],
          description: 'User permission role',
        },
        isVip: { type: 'boolean', description: 'Grant VIP membership', default: false },
        credits: {
          type: 'integer',
          minimum: 0,
          maximum: 9999,
          description: 'Account credit balance',
          default: 500,
        },
      },
      required: ['role'],
    },
    execute: (args) => {
      if (typeof args.name === 'string' && args.name.trim())
        demoState.user.name = args.name.trim()
      if (args.role === 'admin' || args.role === 'editor' || args.role === 'viewer')
        demoState.user.role = args.role
      if (typeof args.isVip === 'boolean')
        demoState.user.isVip = args.isVip
      if (typeof args.credits === 'number' && !Number.isNaN(args.credits))
        demoState.user.credits = args.credits

      pushActivity(`Updated user -> ${demoState.user.name} (${demoState.user.role})`)
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(demoState.user),
          },
        ],
      }
    },
  })

  await safeRegister(mc, {
    name: 'create_mock_items',
    description: 'Generate mock backlog items in one click',
    inputSchema: {
      type: 'object',
      properties: {
        count: {
          type: 'integer',
          minimum: 1,
          maximum: 10,
          description: 'Number of items',
          default: 3,
        },
        category: {
          type: 'string',
          enum: ['bug', 'feature', 'task'],
          description: 'Item category',
        },
        prefix: { type: 'string', description: 'Title prefix', default: 'Mock Item' },
      },
      required: ['count', 'category'],
    },
    execute: (args) => {
      const count = Math.min(10, Math.max(1, Number(args.count) || 1))
      const category = (args.category as DemoItem['category']) || 'task'
      const prefix = typeof args.prefix === 'string' && args.prefix.trim()
        ? args.prefix.trim()
        : 'Mock Item'
      const created: DemoItem[] = []
      for (let i = 0; i < count; i++) {
        const item: DemoItem = {
          id: itemSeq++,
          title: `${prefix} #${itemSeq - 1}`,
          category,
        }
        demoState.items.unshift(item)
        created.push(item)
      }
      pushActivity(`Created ${created.length} ${category} item(s)`)
      return {
        content: [
          { type: 'text', text: `Created ${created.length} ${category} item(s)` },
        ],
      }
    },
  })

  await safeRegister(mc, {
    name: 'reset_demo',
    description: 'Reset all demo state back to defaults',
    annotations: { destructiveHint: true },
    execute: () => {
      demoState.darkCard = false
      demoState.toastMessage = ''
      demoState.discountCode = ''
      demoState.searchResult = ''
      demoState.user = {
        name: 'YunYou',
        role: 'viewer',
        isVip: false,
        credits: 100,
      }
      demoState.items = [
        { id: 1, title: 'Initialize WebMCP workspace', category: 'task' },
      ]
      pushActivity('Demo state reset')
      return {
        content: [
          { type: 'text', text: 'Demo state reset to defaults' },
        ],
      }
    },
  })

  await toggleDiscountTool(true)
}
