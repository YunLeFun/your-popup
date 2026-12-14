<script setup lang="ts">
import type { SerializableTool, ToolExecutionResponse } from '~/features/webmcp/types'
import { computed, ref, watch } from 'vue'
import { buildDefaultArgs, getSchemaProperties, isZeroArgTool, validateArgs } from '~/features/webmcp/schema'
import ResultViewer from './ResultViewer.vue'
import SchemaForm from './SchemaForm.vue'

interface Props {
  tool: SerializableTool
  pinned: boolean
  running: boolean
  disabled?: boolean
  lastResult?: ToolExecutionResponse
  canSavePreset: boolean
}

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
})

const emit = defineEmits<{
  run: [args: Record<string, unknown>]
  togglePin: []
  savePreset: [payload: { label: string, args: Record<string, unknown> }]
}>()

const zeroArg = computed(() => isZeroArgTool(props.tool.inputSchema))
const expanded = ref(!zeroArg.value)
const args = ref<Record<string, unknown>>(buildDefaultArgs(props.tool.inputSchema))
const jsonErrors = ref<string[]>([])
const validationErrors = ref<string[]>([])
const showPresetInput = ref(false)
const presetLabel = ref('')

watch(
  () => props.tool.inputSchema,
  (nextSchema, prevSchema) => {
    if (JSON.stringify(nextSchema ?? null) === JSON.stringify(prevSchema ?? null))
      return

    const defaults = buildDefaultArgs(nextSchema)
    const nextEntries = getSchemaProperties(nextSchema)
    const prevProps = new Map(getSchemaProperties(prevSchema).map(e => [e.key, e.schema.type]))
    const reconciled: Record<string, unknown> = { ...defaults }

    for (const entry of nextEntries) {
      if (Object.hasOwn(args.value, entry.key) && prevProps.get(entry.key) === entry.schema.type)
        reconciled[entry.key] = args.value[entry.key]
    }

    args.value = reconciled
    validationErrors.value = []
  },
)

const sourceBadge = computed(() => {
  if (props.tool.source === 'declarative-form')
    return { label: 'Form', cls: 'bg-amber-500/15 text-amber-700' }
  if (props.tool.source === 'native-imperative')
    return { label: 'Native', cls: 'bg-emerald-500/15 text-emerald-700' }
  return { label: 'JS Tool', cls: 'bg-sky-500/15 text-sky-700' }
})

function collectValidationErrors(): string[] {
  return [
    ...jsonErrors.value,
    ...validateArgs(props.tool.inputSchema, args.value),
  ]
}

function handleRun(): void {
  const errors = collectValidationErrors()
  validationErrors.value = errors
  if (errors.length > 0) {
    expanded.value = true
    return
  }
  emit('run', { ...args.value })
}

function handleSavePreset(): void {
  const errors = collectValidationErrors()
  validationErrors.value = errors
  if (errors.length > 0)
    return

  const label = presetLabel.value.trim() || props.tool.name
  emit('savePreset', {
    label,
    args: { ...args.value },
  })
  presetLabel.value = ''
  showPresetInput.value = false
}
</script>

<template>
  <div class="shadow-xs border border-slate-200 rounded-xl bg-white p-3 transition-colors hover:border-slate-300">
    <div class="flex items-start justify-between gap-2">
      <button
        type="button"
        class="min-w-0 flex-1 text-left"
        @click="expanded = !expanded"
      >
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="truncate text-xs text-slate-900 font-semibold font-mono">{{ props.tool.name }}</span>
          <span class="rounded px-1.5 py-0.5 text-[10px] font-medium" :class="sourceBadge.cls">
            {{ sourceBadge.label }}
          </span>
          <span v-if="props.tool.annotations?.readOnlyHint" class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
            readonly
          </span>
          <span v-if="props.tool.annotations?.destructiveHint" class="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-600">
            destructive
          </span>
        </div>
        <p v-if="props.tool.description" class="mt-1 text-xs text-slate-500 leading-snug">
          {{ props.tool.description }}
        </p>
      </button>

      <div class="flex shrink-0 items-center gap-1">
        <button
          type="button"
          class="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-amber-500"
          :class="{ 'text-amber-500': props.pinned }"
          :title="props.pinned ? 'Unpin from Popup' : 'Pin to Popup'"
          @click="emit('togglePin')"
        >
          <span :class="props.pinned ? 'i-ri-star-fill' : 'i-ri-star-line'" class="text-sm" />
        </button>

        <button
          type="button"
          :disabled="props.running || props.disabled"
          class="inline-flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 text-xs text-white font-medium transition-colors disabled:cursor-not-allowed hover:bg-teal-700 disabled:opacity-60"
          @click="handleRun"
        >
          <span :class="props.running ? 'i-ri-loader-4-line animate-spin' : 'i-ri-play-fill'" class="text-xs" />
          <span>Run</span>
        </button>
      </div>
    </div>

    <div v-if="expanded" class="mt-3 flex flex-col gap-2.5 border-t border-slate-100 pt-2.5">
      <SchemaForm
        v-if="!zeroArg"
        v-model="args"
        :schema="props.tool.inputSchema"
        @invalid-fields="(errs) => { jsonErrors = errs }"
      />
      <p v-else class="m-0 text-[11px] text-slate-400">
        No input parameters declared.
      </p>

      <ul v-if="validationErrors.length" class="m-0 list-disc rounded-md bg-rose-50 py-1.5 pl-5 pr-2 text-[11px] text-rose-600">
        <li v-for="err in validationErrors" :key="err">
          {{ err }}
        </li>
      </ul>

      <div v-if="props.canSavePreset" class="flex items-center justify-between gap-2">
        <button
          v-if="!showPresetInput"
          type="button"
          class="inline-flex items-center gap-1 text-[11px] text-teal-700 font-medium hover:text-teal-800"
          @click="showPresetInput = true"
        >
          <span class="i-ri-bookmark-line" />
          <span>Save as Preset</span>
        </button>

        <form v-else class="w-full flex items-center gap-1.5" @submit.prevent="handleSavePreset">
          <input
            v-model="presetLabel"
            type="text"
            class="min-w-0 flex-1 border border-slate-200 rounded-md px-2 py-1 text-xs outline-none focus:border-teal-500"
            placeholder="Preset label (e.g. Admin User)"
          >
          <button
            type="submit"
            class="rounded-md bg-slate-900 px-2.5 py-1 text-xs text-white font-medium hover:bg-slate-800"
          >
            Save
          </button>
          <button
            type="button"
            class="border border-slate-200 rounded-md px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
            @click="showPresetInput = false"
          >
            Cancel
          </button>
        </form>
      </div>

      <ResultViewer v-if="props.lastResult" :response="props.lastResult" />
    </div>

    <div v-else-if="props.lastResult" class="mt-2.5">
      <ResultViewer :response="props.lastResult" />
    </div>
  </div>
</template>
