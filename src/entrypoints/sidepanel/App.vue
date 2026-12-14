<script setup lang="ts">
import type { ExecutionLog } from '~/features/logs/types'
import type { ToolPreset } from '~/features/presets/types'
import { computed, ref } from 'vue'
import { useExecutionLogs } from '~/features/logs/composables/use-execution-logs'
import { usePresets } from '~/features/presets/composables/use-presets'
import LogList from '~/features/runner/components/LogList.vue'
import ModeBadge from '~/features/runner/components/ModeBadge.vue'
import ToolCard from '~/features/runner/components/ToolCard.vue'
import { useActiveTabTools } from '~/features/webmcp/composables/use-active-tab-tools'

type ActiveTab = 'tools' | 'presets' | 'logs'
type SourceFilter = 'all' | 'imperative' | 'form'

const {
  documentToken,
  origin,
  title,
  mode,
  tools,
  loading,
  runningTool,
  lastResultsByTool,
  errorMessage,
  isUnsupported,
  refresh,
  runTool,
} = useActiveTabTools()

const {
  presets,
  isToolPinned,
  savePreset,
  deletePreset,
  togglePresetPin,
  toggleToolPin,
} = usePresets(origin)

const {
  allLogs,
  originLogs,
  clearLogs,
} = useExecutionLogs(origin)

const activeTab = ref<ActiveTab>('tools')
const searchQuery = ref('')
const sourceFilter = ref<SourceFilter>('all')
const showAllOriginLogs = ref(false)

const filteredTools = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const list = tools.value.filter((tool) => {
    if (sourceFilter.value === 'imperative' && tool.source === 'declarative-form')
      return false
    if (sourceFilter.value === 'form' && tool.source !== 'declarative-form')
      return false
    if (!q)
      return true
    return tool.name.toLowerCase().includes(q) || tool.description.toLowerCase().includes(q)
  })

  return [...list].sort((a, b) => {
    const pinDiff = Number(isToolPinned(b.name)) - Number(isToolPinned(a.name))
    return pinDiff !== 0
      ? pinDiff
      : a.name.localeCompare(b.name)
  })
})

const displayedLogs = computed(() => showAllOriginLogs.value ? allLogs.value : originLogs.value)

function handleSavePreset(toolName: string, payload: { label: string, args: Record<string, unknown> }): void {
  if (!origin.value)
    return
  void savePreset({
    origin: origin.value,
    toolName,
    label: payload.label,
    args: payload.args,
    pinned: true,
  })
}

function handleRunPreset(preset: ToolPreset): void {
  void runTool(preset.toolName, preset.args, preset.label)
}

function handleRerunLog(log: ExecutionLog): void {
  if (!origin.value || log.origin !== origin.value)
    return
  void runTool(log.toolName, log.args, log.presetLabel)
}
</script>

<template>
  <main class="h-screen flex flex-col bg-slate-50 text-slate-900">
    <!-- Top Header -->
    <header class="border-b border-slate-200 bg-white px-4 py-3">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0 flex items-center gap-2.5">
          <img src="/icon.png" alt="Your Popup" class="h-7 w-7 rounded-lg">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h1 class="m-0 text-sm text-slate-900 font-semibold">
                Your Popup Inspector
              </h1>
              <ModeBadge :mode="mode" />
            </div>
            <p class="m-0 truncate text-[11px] text-slate-500" :title="title || origin">
              {{ origin || 'No active site' }}
            </p>
          </div>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1 border border-slate-200 rounded-md bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
          @click="refresh"
        >
          <span class="i-ri-refresh-line" :class="{ 'animate-spin': loading }" />
          <span>Refresh</span>
        </button>
      </div>

      <!-- Navigation Tabs -->
      <nav class="mt-3 flex gap-1 rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          class="flex-1 rounded-md py-1.5 text-xs font-medium transition-colors"
          :class="activeTab === 'tools' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'"
          @click="activeTab = 'tools'"
        >
          Tools ({{ tools.length }})
        </button>
        <button
          type="button"
          class="flex-1 rounded-md py-1.5 text-xs font-medium transition-colors"
          :class="activeTab === 'presets' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'"
          @click="activeTab = 'presets'"
        >
          Presets ({{ presets.length }})
        </button>
        <button
          type="button"
          class="flex-1 rounded-md py-1.5 text-xs font-medium transition-colors"
          :class="activeTab === 'logs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'"
          @click="activeTab = 'logs'"
        >
          Logs ({{ originLogs.length }})
        </button>
      </nav>
    </header>

    <!-- Content -->
    <div class="flex-1 overflow-y-auto p-4">
      <!-- TOOLS TAB -->
      <template v-if="activeTab === 'tools'">
        <div v-if="isUnsupported" class="border border-slate-200 rounded-xl bg-white p-6 text-center text-xs text-slate-500">
          <p class="m-0 text-sm text-slate-700 font-medium">
            Page not inspectable
          </p>
          <p class="mt-1.5 text-xs text-slate-400">
            {{ errorMessage || 'Open a normal web page (http/https) to inspect and run WebMCP tools.' }}
          </p>
        </div>

        <div v-else class="space-y-3">
          <div class="flex flex-col gap-2">
            <div class="flex items-center gap-2 border border-slate-200 rounded-lg bg-white px-2.5 py-1.5 focus-within:border-teal-500">
              <span class="i-ri-search-line text-xs text-slate-400" />
              <input
                v-model="searchQuery"
                type="text"
                class="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-slate-400"
                placeholder="Search tools by name or description..."
              >
            </div>

            <div class="flex items-center gap-1.5">
              <button
                v-for="filter in ([
                  { id: 'all', label: 'All' },
                  { id: 'imperative', label: 'JS Tools' },
                  { id: 'form', label: 'HTML Forms' },
                ] as const)"
                :key="filter.id"
                type="button"
                class="border rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                :class="sourceFilter === filter.id ? 'border-teal-500 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'"
                @click="sourceFilter = filter.id"
              >
                {{ filter.label }}
              </button>
            </div>
          </div>

          <div v-if="filteredTools.length" class="space-y-2.5">
            <ToolCard
              v-for="tool in filteredTools"
              :key="`${origin}:${documentToken}:${tool.name}`"
              :tool="tool"
              :pinned="isToolPinned(tool.name)"
              :running="runningTool === tool.name"
              :disabled="loading || !documentToken"
              :last-result="lastResultsByTool[tool.name]"
              :can-save-preset="Boolean(origin)"
              @run="(args) => runTool(tool.name, args)"
              @toggle-pin="toggleToolPin(tool.name)"
              @save-preset="(payload) => handleSavePreset(tool.name, payload)"
            />
          </div>

          <div v-else-if="!loading" class="border border-slate-300 rounded-xl border-dashed bg-white p-5 text-xs text-slate-500">
            <div class="text-slate-800 font-medium">
              No matching WebMCP tools found
            </div>
            <p class="mt-1 text-[11px] leading-relaxed">
              Your Popup works zero-flag via Polyfill and coexists seamlessly when Chrome's native <code class="rounded bg-slate-100 px-1">document.modelContext</code> is enabled.
            </p>
            <pre class="mt-2.5 overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100 font-mono">await document.modelContext.registerTool({
  name: 'set_demo_user',
  description: 'Mock logged-in user role',
  inputSchema: {
    type: 'object',
    properties: {
      role: { type: 'string', enum: ['admin', 'member'] },
    },
    required: ['role'],
  },
  execute: ({ role }) => ({ ok: true, role }),
})</pre>
          </div>
        </div>
      </template>

      <!-- PRESETS TAB -->
      <template v-else-if="activeTab === 'presets'">
        <div v-if="presets.length" class="space-y-2.5">
          <div
            v-for="preset in presets"
            :key="preset.id"
            class="border border-slate-200 rounded-xl bg-white p-3"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-xs text-slate-900 font-semibold">{{ preset.label }}</span>
                  <span v-if="preset.pinned" class="rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] text-teal-700 font-medium">
                    Pinned
                  </span>
                </div>
                <div class="mt-0.5 text-[11px] text-slate-400 font-mono">
                  {{ preset.toolName }}
                </div>
              </div>

              <div class="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  class="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-amber-500"
                  :class="{ 'text-amber-500': preset.pinned }"
                  :title="preset.pinned ? 'Unpin from top' : 'Pin to top'"
                  @click="togglePresetPin(preset.id)"
                >
                  <span :class="preset.pinned ? 'i-ri-star-fill' : 'i-ri-star-line'" />
                </button>
                <button
                  type="button"
                  class="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  title="Delete preset"
                  @click="deletePreset(preset.id)"
                >
                  <span class="i-ri-delete-bin-line" />
                </button>
                <button
                  type="button"
                  :disabled="loading || !documentToken || runningTool === preset.toolName"
                  class="inline-flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-xs text-white font-medium hover:bg-teal-700 disabled:opacity-60"
                  @click="handleRunPreset(preset)"
                >
                  <span class="i-ri-play-fill text-xs" />
                  Run
                </button>
              </div>
            </div>

            <pre class="m-0 mt-2 max-h-24 overflow-auto rounded-md bg-slate-50 p-2 text-[11px] text-slate-700 font-mono">{{ JSON.stringify(preset.args, null, 2) }}</pre>
          </div>
        </div>

        <div v-else class="border border-slate-300 rounded-xl border-dashed bg-white p-6 text-center text-xs text-slate-400">
          <p class="m-0 text-slate-700 font-medium">
            No saved presets for {{ origin || 'this origin' }}
          </p>
          <p class="mt-1 text-[11px]">
            Expand any tool in the Tools tab and click "Save as Preset" to turn parameterized tools into 1-click Popup buttons.
          </p>
        </div>
      </template>

      <!-- LOGS TAB -->
      <template v-else>
        <div class="mb-3 flex items-center justify-between gap-2">
          <label class="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <input v-model="showAllOriginLogs" type="checkbox" class="h-3.5 w-3.5 accent-teal-600">
            <span>Show all origins</span>
          </label>

          <button
            v-if="displayedLogs.length"
            type="button"
            class="border border-slate-200 rounded-md bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100"
            @click="clearLogs(showAllOriginLogs ? undefined : origin)"
          >
            Clear
          </button>
        </div>

        <LogList :logs="displayedLogs" :current-origin="origin" @rerun="handleRerunLog" />
      </template>
    </div>
  </main>
</template>
