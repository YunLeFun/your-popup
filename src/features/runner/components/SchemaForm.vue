<script setup lang="ts">
import type { JsonSchemaObject } from '~/features/webmcp/types'
import { computed, reactive, watch } from 'vue'
import { getSchemaProperties } from '~/features/webmcp/schema'

interface Props {
  schema?: JsonSchemaObject
  compact?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  compact: false,
})

const emit = defineEmits<{
  invalidFields: [errors: string[]]
}>()

const modelValue = defineModel<Record<string, unknown>>({ required: true })

const entries = computed(() => getSchemaProperties(props.schema))
const localValues = ref<Record<string, unknown>>({ ...modelValue.value })
const jsonDrafts = reactive<Record<string, string>>({})
const jsonErrors = reactive<Record<string, string>>({})

function emitInvalidFields(): void {
  const list = Object.entries(jsonErrors).map(([key, msg]) => `"${key}" has invalid JSON: ${msg}`)
  emit('invalidFields', list)
}

watch(
  () => [props.schema, modelValue.value],
  () => {
    localValues.value = { ...modelValue.value }
    const activeJsonKeys = new Set<string>()
    for (const { key, schema } of entries.value) {
      if (schema.type === 'object' || schema.type === 'array') {
        activeJsonKeys.add(key)
        if (jsonErrors[key])
          continue
        const val = localValues.value[key]
        jsonDrafts[key] = val !== undefined
          ? JSON.stringify(val, null, 2)
          : ''
      }
    }
    // Prune drafts and errors for fields removed in an updated schema
    for (const key of Object.keys(jsonErrors)) {
      if (!activeJsonKeys.has(key))
        delete jsonErrors[key]
    }
    for (const key of Object.keys(jsonDrafts)) {
      if (!activeJsonKeys.has(key))
        delete jsonDrafts[key]
    }
    emitInvalidFields()
  },
  { immediate: true },
)

function updateField(key: string, value: unknown): void {
  localValues.value = {
    ...localValues.value,
    [key]: value,
  }
  modelValue.value = localValues.value
}

function updateNumberField(key: string, raw: string): void {
  if (raw.trim() === '') {
    const next = { ...localValues.value }
    delete next[key]
    localValues.value = next
    modelValue.value = next
    return
  }
  const num = Number(raw)
  updateField(key, Number.isNaN(num)
    ? raw
    : num)
}

function updateJsonField(key: string, raw: string): void {
  jsonDrafts[key] = raw
  if (!raw.trim()) {
    delete jsonErrors[key]
    emitInvalidFields()
    const next = { ...localValues.value }
    delete next[key]
    localValues.value = next
    modelValue.value = next
    return
  }
  try {
    const parsed = JSON.parse(raw)
    delete jsonErrors[key]
    emitInvalidFields()
    updateField(key, parsed)
  }
  catch (err) {
    jsonErrors[key] = err instanceof Error
      ? err.message
      : 'Invalid JSON'
    emitInvalidFields()
  }
}

function parseEnumSelectValue(raw: string, enumValues: Array<string | number | boolean>): unknown {
  if (raw === '')
    return undefined
  const match = enumValues.find(item => String(item) === raw)
  return match ?? raw
}
</script>

<template>
  <div v-if="entries.length" class="flex flex-col" :class="compact ? 'gap-2' : 'gap-2.5'">
    <div v-for="entry in entries" :key="entry.key" class="flex flex-col gap-1">
      <div class="flex items-center justify-between gap-2">
        <label class="text-xs text-slate-700 font-medium font-mono">
          {{ entry.key }}
          <span v-if="entry.required" class="text-rose-500">*</span>
        </label>
        <span class="text-[10px] text-slate-400 font-mono">
          {{ entry.schema.enum ? 'enum' : entry.schema.type || 'string' }}
        </span>
      </div>

      <p v-if="entry.schema.description && !compact" class="m-0 text-[11px] text-slate-500 leading-snug">
        {{ entry.schema.description }}
      </p>

      <!-- Boolean -->
      <label
        v-if="entry.schema.type === 'boolean'"
        class="inline-flex cursor-pointer select-none items-center gap-2 border border-slate-200 rounded-md bg-white px-2.5 py-1.5 text-xs text-slate-700"
      >
        <input
          type="checkbox"
          class="h-3.5 w-3.5 accent-teal-600"
          :checked="Boolean(modelValue[entry.key])"
          @change="updateField(entry.key, ($event.target as HTMLInputElement).checked)"
        >
        <span>{{ Boolean(modelValue[entry.key]) ? 'true' : 'false' }}</span>
      </label>

      <!-- Enum select -->
      <select
        v-else-if="entry.schema.enum && entry.schema.enum.length"
        class="w-full border border-slate-200 rounded-md bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-500"
        :value="modelValue[entry.key] !== undefined ? String(modelValue[entry.key]) : ''"
        @change="updateField(entry.key, parseEnumSelectValue(($event.target as HTMLSelectElement).value, entry.schema.enum!))"
      >
        <option v-if="!entry.required" value="">
          (optional)
        </option>
        <option v-for="opt in entry.schema.enum" :key="String(opt)" :value="String(opt)">
          {{ String(opt) }}
        </option>
      </select>

      <!-- Number / Integer -->
      <input
        v-else-if="entry.schema.type === 'number' || entry.schema.type === 'integer'"
        type="number"
        class="w-full border border-slate-200 rounded-md bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-500"
        :min="entry.schema.minimum"
        :max="entry.schema.maximum"
        :step="entry.schema.type === 'integer' ? 1 : 'any'"
        :value="modelValue[entry.key] ?? ''"
        :placeholder="entry.schema.description || '0'"
        @input="updateNumberField(entry.key, ($event.target as HTMLInputElement).value)"
      >

      <!-- Object / Array JSON -->
      <div v-else-if="entry.schema.type === 'object' || entry.schema.type === 'array'" class="flex flex-col gap-1">
        <textarea
          rows="3"
          class="w-full resize-y border border-slate-200 rounded-md bg-white px-2.5 py-1.5 text-xs text-slate-800 font-mono outline-none focus:border-teal-500"
          :value="jsonDrafts[entry.key] ?? ''"
          :placeholder="entry.schema.type === 'array' ? '[]' : '{}'"
          @input="updateJsonField(entry.key, ($event.target as HTMLTextAreaElement).value)"
        />
        <span v-if="jsonErrors[entry.key]" class="text-[11px] text-rose-600">
          {{ jsonErrors[entry.key] }}
        </span>
      </div>

      <!-- String default -->
      <input
        v-else
        type="text"
        class="w-full border border-slate-200 rounded-md bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-500"
        :value="modelValue[entry.key] ?? ''"
        :placeholder="entry.schema.description || `Enter ${entry.key}`"
        @input="updateField(entry.key, ($event.target as HTMLInputElement).value)"
      >
    </div>
  </div>
</template>
