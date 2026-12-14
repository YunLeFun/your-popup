<script setup lang="ts">
import type { WebMcpRuntimeMode } from '~/features/webmcp/types'

interface Props {
  mode: WebMcpRuntimeMode
}

const props = defineProps<Props>()

const labelMap: Record<WebMcpRuntimeMode, string> = {
  native: 'Native WebMCP',
  polyfill: 'Polyfill',
  unsupported: 'Restricted',
}

const classMap: Record<WebMcpRuntimeMode, string> = {
  native: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/30',
  polyfill: 'bg-teal-500/15 text-teal-700 border-teal-500/30',
  unsupported: 'bg-slate-500/15 text-slate-600 border-slate-400/30',
}
</script>

<template>
  <span
    class="inline-flex items-center gap-1 border rounded-full px-2 py-0.5 text-[11px] font-medium leading-tight"
    :class="classMap[props.mode]"
  >
    <span
      class="h-1.5 w-1.5 rounded-full"
      :class="{
        'bg-emerald-500': props.mode === 'native',
        'bg-teal-500': props.mode === 'polyfill',
        'bg-slate-400': props.mode === 'unsupported',
      }"
    />
    {{ labelMap[props.mode] }}
  </span>
</template>
