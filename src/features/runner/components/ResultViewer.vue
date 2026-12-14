<script setup lang="ts">
import type { ToolExecutionResponse } from '~/features/webmcp/types'
import { computed, ref } from 'vue'

interface Props {
  response: ToolExecutionResponse
}

const props = defineProps<Props>()

const showRaw = ref(false)
const copied = ref(false)

const extractedText = computed(() => {
  const res = props.response.result as { content?: Array<{ type?: string, text?: string }> } | undefined
  if (!res || typeof res !== 'object' || !Array.isArray(res.content))
    return null
  const textParts = res.content
    .filter(item => item && item.type === 'text' && typeof item.text === 'string')
    .map(item => item.text as string)
  return textParts.length > 0
    ? textParts.join('\n')
    : null
})

const formattedRaw = computed(() => {
  if (props.response.result === undefined)
    return 'undefined'
  try {
    return JSON.stringify(props.response.result, null, 2)
  }
  catch {
    return String(props.response.result)
  }
})

async function copyOutput(): Promise<void> {
  const payload = props.response.ok
    ? (extractedText.value && !showRaw.value
        ? extractedText.value
        : formattedRaw.value)
    : (props.response.error ?? 'Error')
  try {
    await navigator.clipboard.writeText(payload)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 1500)
  }
  catch {
    // Ignore clipboard rejection in restricted contexts
  }
}
</script>

<template>
  <div
    class="border rounded-lg p-2.5 text-xs"
    :class="props.response.ok
      ? 'border-emerald-200 bg-emerald-50/50'
      : props.response.uncertainOutcome
        ? 'border-amber-200 bg-amber-50/70'
        : 'border-rose-200 bg-rose-50/70'"
  >
    <div class="mb-1.5 flex items-center justify-between gap-2">
      <div
        class="flex items-center gap-1.5 font-medium"
        :class="props.response.ok
          ? 'text-emerald-700'
          : props.response.uncertainOutcome
            ? 'text-amber-700'
            : 'text-rose-700'"
      >
        <span
          :class="props.response.ok
            ? 'i-ri-checkbox-circle-line'
            : props.response.uncertainOutcome
              ? 'i-ri-time-line'
              : 'i-ri-error-warning-line'"
        />
        <span>
          {{ props.response.ok
            ? 'Success'
            : props.response.uncertainOutcome
              ? 'Timed out (outcome unknown)'
              : 'Failed' }}
        </span>
        <span class="text-[11px] font-normal opacity-75">· {{ props.response.durationMs }} ms</span>
      </div>

      <div class="flex items-center gap-1">
        <button
          v-if="props.response.ok && extractedText !== null"
          type="button"
          class="border border-slate-200 rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50"
          @click="showRaw = !showRaw"
        >
          {{ showRaw ? 'Text' : 'Raw JSON' }}
        </button>
        <button
          type="button"
          class="border border-slate-200 rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50"
          @click="copyOutput"
        >
          {{ copied ? 'Copied' : 'Copy' }}
        </button>
      </div>
    </div>

    <pre
      v-if="!props.response.ok"
      class="m-0 max-h-36 overflow-auto whitespace-pre-wrap break-all text-[11px] font-mono"
      :class="props.response.uncertainOutcome ? 'text-amber-800' : 'text-rose-700'"
    >{{ props.response.error }}</pre>

    <pre
      v-else-if="extractedText !== null && !showRaw"
      class="m-0 max-h-44 overflow-auto whitespace-pre-wrap break-words rounded bg-white/80 p-2 text-[11px] text-slate-800 font-mono"
    >{{ extractedText }}</pre>

    <pre
      v-else
      class="m-0 max-h-44 overflow-auto whitespace-pre-wrap break-words rounded bg-white/80 p-2 text-[11px] text-slate-800 font-mono"
    >{{ formattedRaw }}</pre>
  </div>
</template>
