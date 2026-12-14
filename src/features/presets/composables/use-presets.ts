import type { Ref } from 'vue'
import type { SavePresetInput, ToolPreset } from '../types'
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import {
  deletePreset,
  pinnedToolsStorage,
  presetsStorage,
  savePreset,
  togglePresetPin,
  toggleToolPin,
} from '../storage'

/**
 * Reactive composable exposing saved presets and pinned tool names for the active origin.
 *
 * @param origin - Reactive URL origin of the active tab
 */
export function usePresets(origin: Ref<string>) {
  const allPresets = ref<Record<string, ToolPreset[]>>({})
  const allPinnedTools = ref<Record<string, string[]>>({})

  const presets = computed<ToolPreset[]>(() => {
    if (!origin.value)
      return []
    return allPresets.value[origin.value] ?? []
  })

  const pinnedPresets = computed<ToolPreset[]>(() => {
    return presets.value.filter(preset => preset.pinned)
  })

  const pinnedToolNames = computed<string[]>(() => {
    if (!origin.value)
      return []
    return allPinnedTools.value[origin.value] ?? []
  })

  let unwatchPresets: (() => void) | undefined
  let unwatchPinned: (() => void) | undefined

  onMounted(async () => {
    allPresets.value = await presetsStorage.getValue()
    allPinnedTools.value = await pinnedToolsStorage.getValue()

    unwatchPresets = presetsStorage.watch((next) => {
      allPresets.value = next ?? {}
    })
    unwatchPinned = pinnedToolsStorage.watch((next) => {
      allPinnedTools.value = next ?? {}
    })
  })

  onScopeDispose(() => {
    unwatchPresets?.()
    unwatchPinned?.()
  })

  function isToolPinned(toolName: string): boolean {
    return pinnedToolNames.value.includes(toolName)
  }

  return {
    presets,
    pinnedPresets,
    pinnedToolNames,
    isToolPinned,
    savePreset: (input: SavePresetInput) => savePreset(input),
    deletePreset: (presetId: string) => deletePreset(origin.value, presetId),
    togglePresetPin: (presetId: string) => togglePresetPin(origin.value, presetId),
    toggleToolPin: (toolName: string) => toggleToolPin(origin.value, toolName),
  }
}
