<script setup lang="ts">
import type { ToolPreset } from '~/features/presets/types'
import type { SerializableTool } from '~/features/webmcp/types'
import { computed, reactive, ref, watch } from 'vue'
import { usePresets } from '~/features/presets/composables/use-presets'
import ModeBadge from '~/features/runner/components/ModeBadge.vue'
import SchemaForm from '~/features/runner/components/SchemaForm.vue'
import { useActiveTabTools } from '~/features/webmcp/composables/use-active-tab-tools'
import { buildDefaultArgs, isZeroArgTool, validateArgs } from '~/features/webmcp/schema'

const {
  tabId,
  windowId,
  documentToken,
  origin,
  mode,
  tools,
  loading,
  runningTool,
  lastRun,
  errorMessage,
  isUnsupported,
  refresh,
  runTool,
} = useActiveTabTools()

const {
  presets,
  isToolPinned,
} = usePresets(origin)

const query = ref('')
const expandedTool = ref<string | null>(null)
const draftArgsMap = reactive<Record<string, Record<string, unknown>>>({})
const jsonErrorsMap = reactive<Record<string, string[]>>({})
const formErrors = ref<string[]>([])

watch([tabId, origin, documentToken], () => {
  expandedTool.value = null
  formErrors.value = []
  for (const key of Object.keys(draftArgsMap))
    delete draftArgsMap[key]
  for (const key of Object.keys(jsonErrorsMap))
    delete jsonErrorsMap[key]
})

const hasSidePanelApi = computed(() => typeof chrome !== 'undefined' && Boolean(chrome.sidePanel?.open))

const filteredPresets = computed(() => {
  const q = query.value.trim().toLowerCase()
  const sorted = [...presets.value].sort((a, b) => Number(b.pinned) - Number(a.pinned))
  if (!q)
    return sorted
  return sorted.filter(p => p.label.toLowerCase().includes(q) || p.toolName.toLowerCase().includes(q))
})

const sortedTools = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = q
    ? tools.value.filter(t => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q))
    : [...tools.value]

  return list.sort((a, b) => {
    const pinDiff = Number(isToolPinned(b.name)) - Number(isToolPinned(a.name))
    if (pinDiff !== 0)
      return pinDiff
    const zeroDiff = Number(isZeroArgTool(b.inputSchema)) - Number(isZeroArgTool(a.inputSchema))
    if (zeroDiff !== 0)
      return zeroDiff
    return a.name.localeCompare(b.name)
  })
})

const showSearch = computed(() => tools.value.length + presets.value.length > 4)

function getDraftArgs(tool: SerializableTool): Record<string, unknown> {
  const existing = draftArgsMap[tool.name]
  if (existing)
    return existing
  const defaults = buildDefaultArgs(tool.inputSchema)
  draftArgsMap[tool.name] = defaults
  return defaults
}

function setDraftArgs(toolName: string, next: Record<string, unknown>): void {
  draftArgsMap[toolName] = next
}

function handleToolClick(tool: SerializableTool): void {
  if (isZeroArgTool(tool.inputSchema)) {
    void runTool(tool.name, {})
    return
  }

  formErrors.value = []
  if (expandedTool.value === tool.name) {
    expandedTool.value = null
  }
  else {
    getDraftArgs(tool)
    expandedTool.value = tool.name
  }
}

function handleRunExpanded(tool: SerializableTool): void {
  const args = getDraftArgs(tool)
  const errors = [
    ...(jsonErrorsMap[tool.name] ?? []),
    ...validateArgs(tool.inputSchema, args),
  ]
  formErrors.value = errors
  if (errors.length > 0)
    return
  void runTool(tool.name, { ...args })
}

function handleRunPreset(preset: ToolPreset): void {
  void runTool(preset.toolName, preset.args, preset.label)
}

function openSidePanel(): void {
  if (typeof chrome === 'undefined' || !chrome.sidePanel?.open || windowId.value === undefined)
    return
  void chrome.sidePanel.open({ windowId: windowId.value }).then(() => {
    window.close()
  }).catch(() => {
    // Keep popup open if sidePanel fails to open
  })
}

const lastRunOutputPreview = computed(() => {
  if (!lastRun.value)
    return ''
  const { response } = lastRun.value
  if (!response.ok)
    return response.error ?? 'Execution failed'
  const res = response.result as { content?: Array<{ type?: string, text?: string }> } | undefined
  if (res && typeof res === 'object' && Array.isArray(res.content)) {
    const text = res.content.find(c => c?.type === 'text' && typeof c.text === 'string')?.text
    if (text)
      return text
  }
  return response.result === undefined
    ? 'Done'
    : JSON.stringify(response.result)
})
</script>

<template>
  <main class="max-h-[560px] w-[360px] flex flex-col bg-slate-50 text-slate-900">
    <!-- Header -->
    <header class="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5">
      <div class="min-w-0 flex items-center gap-2">
        <img src="/icon.png" alt="Your Popup" class="h-6 w-6 rounded-md">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="text-xs text-slate-900 font-semibold">Your Popup</span>
            <ModeBadge :mode="mode" />
          </div>
          <p class="m-0 truncate text-[11px] text-slate-400">
            {{ origin || 'No active origin' }}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <button
          type="button"
          class="h-7 w-7 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          title="Refresh tools"
          @click="refresh"
        >
          <span class="i-ri-refresh-line text-sm" :class="{ 'animate-spin': loading }" />
        </button>

        <button
          v-if="hasSidePanelApi"
          type="button"
          class="inline-flex items-center gap-1 border border-slate-200 rounded-md bg-white px-2 py-1 text-[11px] text-slate-700 font-medium hover:bg-slate-100"
          title="Open Inspector Side Panel"
          @click="openSidePanel"
        >
          <span class="i-ri-layout-right-line text-xs text-teal-600" />
          <span>Inspector</span>
        </button>
      </div>
    </header>

    <!-- Search -->
    <div v-if="showSearch && !isUnsupported" class="border-b border-slate-200/80 bg-white px-3.5 py-2">
      <div class="flex items-center gap-1.5 border border-slate-200 rounded-lg bg-slate-50 px-2.5 py-1 focus-within:border-teal-500 focus-within:bg-white">
        <span class="i-ri-search-line text-xs text-slate-400" />
        <input
          v-model="query"
          type="text"
          class="min-w-0 flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
          placeholder="Filter actions & presets..."
        >
      </div>
    </div>

    <!-- Body -->
    <div class="flex-1 overflow-y-auto p-3 space-y-3">
      <!-- Restricted / Error -->
      <div v-if="isUnsupported" class="border border-slate-200 rounded-xl bg-white p-4 text-center text-xs text-slate-500">
        <div class="mx-auto mb-2 h-8 w-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-400">
          <span class="i-ri-shield-keyhole-line text-base" />
        </div>
        <p class="m-0 text-slate-700 font-medium">
          Page not inspectable
        </p>
        <p class="mt-1 text-[11px] text-slate-400">
          {{ errorMessage || 'Browser internal pages and extension stores do not allow script inspection.' }}
        </p>
      </div>

      <template v-else>
        <!-- Saved Presets -->
        <section v-if="filteredPresets.length" class="space-y-1.5">
          <div class="flex items-center justify-between px-0.5">
            <span class="text-[11px] text-slate-500 font-semibold tracking-wider uppercase">
              Presets
            </span>
            <span class="text-[10px] text-slate-400">{{ filteredPresets.length }}</span>
          </div>

          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="preset in filteredPresets"
              :key="preset.id"
              type="button"
              :disabled="loading || !documentToken || runningTool === preset.toolName"
              class="flex flex-col items-start border border-teal-200/80 rounded-lg bg-white px-2.5 py-2 text-left transition-all hover:border-teal-400 hover:bg-teal-50/40 disabled:opacity-60"
              @click="handleRunPreset(preset)"
            >
              <div class="w-full flex items-center justify-between gap-1">
                <span class="truncate text-xs text-slate-800 font-medium">{{ preset.label }}</span>
                <span
                  :class="runningTool === preset.toolName ? 'i-ri-loader-4-line animate-spin text-teal-600' : 'i-ri-flashlight-fill text-teal-500'"
                  class="shrink-0 text-xs"
                />
              </div>
              <span class="mt-0.5 w-full truncate text-[10px] text-slate-400 font-mono">
                {{ preset.toolName }}
              </span>
            </button>
          </div>
        </section>

        <!-- Registered Tools -->
        <section v-if="sortedTools.length" class="space-y-1.5">
          <div class="flex items-center justify-between px-0.5">
            <span class="text-[11px] text-slate-500 font-semibold tracking-wider uppercase">
              WebMCP Actions
            </span>
            <span class="text-[10px] text-slate-400">{{ sortedTools.length }}</span>
          </div>

          <div class="flex flex-col gap-1.5">
            <div
              v-for="tool in sortedTools"
              :key="tool.name"
              class="overflow-hidden border border-slate-200 rounded-lg bg-white transition-colors hover:border-slate-300"
            >
              <button
                type="button"
                :disabled="loading || !documentToken || runningTool === tool.name"
                class="w-full flex items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-slate-50 disabled:opacity-60"
                @click="handleToolClick(tool)"
              >
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <span v-if="isToolPinned(tool.name)" class="i-ri-star-fill shrink-0 text-[11px] text-amber-500" />
                    <span class="truncate text-xs text-slate-900 font-medium font-mono">{{ tool.name }}</span>
                    <span
                      v-if="tool.source === 'declarative-form'"
                      class="rounded bg-amber-500/15 px-1 py-0.2 text-[9px] text-amber-700 font-medium"
                    >
                      Form
                    </span>
                  </div>
                  <p v-if="tool.description" class="m-0 mt-0.5 truncate text-[11px] text-slate-500">
                    {{ tool.description }}
                  </p>
                </div>

                <div class="flex shrink-0 items-center gap-1">
                  <span
                    v-if="runningTool === tool.name"
                    class="i-ri-loader-4-line animate-spin text-sm text-teal-600"
                  />
                  <span
                    v-else-if="isZeroArgTool(tool.inputSchema)"
                    class="inline-flex items-center gap-0.5 rounded bg-teal-600/10 px-1.5 py-0.5 text-[10px] text-teal-700 font-medium"
                  >
                    <span class="i-ri-play-fill text-[10px]" />
                    Run
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 font-medium"
                  >
                    Args
                    <span :class="expandedTool === tool.name ? 'i-ri-arrow-up-s-line' : 'i-ri-arrow-down-s-line'" />
                  </span>
                </div>
              </button>

              <div v-if="expandedTool === tool.name && !isZeroArgTool(tool.inputSchema)" class="border-t border-slate-100 bg-slate-50/70 p-2.5 space-y-2">
                <SchemaForm
                  :model-value="getDraftArgs(tool)"
                  :schema="tool.inputSchema"
                  compact
                  @update:model-value="(val) => setDraftArgs(tool.name, val)"
                  @invalid-fields="(errs) => { jsonErrorsMap[tool.name] = errs }"
                />

                <ul v-if="formErrors.length" class="m-0 list-disc rounded bg-rose-50 py-1 pl-4 pr-2 text-[10px] text-rose-600">
                  <li v-for="err in formErrors" :key="err">
                    {{ err }}
                  </li>
                </ul>

                <div class="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    v-if="hasSidePanelApi"
                    type="button"
                    class="text-[11px] text-slate-500 hover:text-teal-700"
                    @click="openSidePanel"
                  >
                    Save preset in Inspector →
                  </button>
                  <button
                    type="button"
                    :disabled="loading || !documentToken || runningTool === tool.name"
                    class="ml-auto inline-flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-xs text-white font-medium hover:bg-teal-700 disabled:opacity-60"
                    @click="handleRunExpanded(tool)"
                  >
                    <span class="i-ri-play-fill text-xs" />
                    Execute
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Empty State -->
        <div v-else-if="!loading" class="border border-slate-300 rounded-xl border-dashed bg-white p-4 text-xs">
          <div class="flex items-center gap-2 text-slate-800 font-medium">
            <span class="i-ri-terminal-box-line text-base text-teal-600" />
            <span>No WebMCP tools registered on this page</span>
          </div>
          <p class="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
            Register actions in your app using standard WebMCP or declarative HTML forms:
          </p>
          <pre class="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2.5 text-[10px] text-slate-100 leading-relaxed font-mono">document.modelContext.registerTool({
  name: 'mock_admin',
  description: 'Switch to admin role',
  execute: () => ({ role: 'admin' }),
})</pre>
        </div>
      </template>
    </div>

    <!-- Last execution status footer -->
    <footer
      v-if="lastRun"
      class="flex items-center justify-between gap-2 border-t px-3.5 py-2 text-[11px]"
      :class="lastRun.response.ok ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'"
    >
      <div class="min-w-0 flex items-center gap-1.5">
        <span :class="lastRun.response.ok ? 'i-ri-checkbox-circle-fill text-emerald-600' : 'i-ri-close-circle-fill text-rose-600'" class="shrink-0" />
        <span class="truncate font-medium font-mono">
          {{ lastRun.presetLabel || lastRun.toolName }}
        </span>
        <span class="shrink-0 opacity-70">· {{ lastRun.response.durationMs }}ms</span>
        <span v-if="lastRunOutputPreview" class="truncate opacity-80">
          — {{ lastRunOutputPreview }}
        </span>
      </div>

      <button
        v-if="hasSidePanelApi"
        type="button"
        class="shrink-0 font-medium underline hover:opacity-80"
        @click="openSidePanel"
      >
        Logs
      </button>
    </footer>
  </main>
</template>
