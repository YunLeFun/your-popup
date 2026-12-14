<script setup lang="ts">
import type { ExecutionLog } from '~/features/logs/types'
import { ref } from 'vue'

interface Props {
  logs: ExecutionLog[]
  currentOrigin: string
}

const props = defineProps<Props>()

const emit = defineEmits<{
  rerun: [log: ExecutionLog]
}>()

const expandedId = ref<string | null>(null)

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function toggleExpand(id: string): void {
  expandedId.value = expandedId.value === id
    ? null
    : id
}
</script>

<template>
  <div v-if="props.logs.length" class="flex flex-col gap-2">
    <div
      v-for="log in props.logs"
      :key="log.id"
      class="border border-slate-200 rounded-lg bg-white p-2.5 text-xs"
    >
      <div class="flex items-center justify-between gap-2">
        <button
          type="button"
          class="min-w-0 flex flex-1 items-center gap-2 text-left"
          @click="toggleExpand(log.id)"
        >
          <span
            class="h-2 w-2 shrink-0 rounded-full"
            :class="log.ok ? 'bg-emerald-500' : 'bg-rose-500'"
          />
          <span class="truncate text-slate-900 font-medium font-mono">
            {{ log.presetLabel ? `${log.presetLabel} (${log.toolName})` : log.toolName }}
          </span>
        </button>

        <div class="flex shrink-0 items-center gap-2">
          <span class="text-[11px] text-slate-400">{{ log.durationMs }}ms · {{ formatTime(log.executedAt) }}</span>
          <button
            type="button"
            :disabled="!props.currentOrigin || log.origin !== props.currentOrigin"
            class="border border-slate-200 rounded px-1.5 py-0.5 text-[11px] text-slate-600 disabled:cursor-not-allowed hover:bg-slate-50 disabled:opacity-45"
            :title="log.origin === props.currentOrigin ? 'Re-run with same args' : `Blocked: recorded on ${log.origin}`"
            @click="emit('rerun', log)"
          >
            Re-run
          </button>
        </div>
      </div>

      <div v-if="expandedId === log.id" class="mt-2 flex flex-col gap-1.5 border-t border-slate-100 pt-2">
        <div class="truncate text-[10px] text-slate-400">
          {{ log.origin }}
        </div>
        <div>
          <div class="mb-0.5 text-[10px] text-slate-500 font-medium uppercase">
            Args
          </div>
          <pre class="m-0 max-h-28 overflow-auto rounded bg-slate-50 p-1.5 text-[11px] text-slate-700 font-mono">{{ JSON.stringify(log.args, null, 2) }}</pre>
        </div>
        <div>
          <div class="mb-0.5 text-[10px] font-medium uppercase" :class="log.ok ? 'text-emerald-700' : 'text-rose-700'">
            {{ log.ok ? 'Result' : 'Error' }}
          </div>
          <pre class="m-0 max-h-36 overflow-auto rounded bg-slate-50 p-1.5 text-[11px] font-mono" :class="log.ok ? 'text-slate-700' : 'text-rose-700'">{{ log.ok ? JSON.stringify(log.result, null, 2) : log.error }}</pre>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="border border-slate-200 rounded-xl border-dashed p-6 text-center text-xs text-slate-400">
    No execution logs yet. Run any WebMCP tool to record results here.
  </div>
</template>
