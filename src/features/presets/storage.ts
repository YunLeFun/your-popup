import type { SavePresetInput, ToolPreset } from './types'
import { storage } from 'wxt/utils/storage'
import { safeSerialize } from '~/features/webmcp/schema'

/**
 * Persistent storage for tool parameter presets grouped by site origin.
 */
export const presetsStorage = storage.defineItem<Record<string, ToolPreset[]>>(
  'local:webmcp-presets',
  {
    fallback: {},
  },
)

/**
 * Persistent storage for pinned tool names grouped by site origin.
 */
export const pinnedToolsStorage = storage.defineItem<Record<string, string[]>>(
  'local:webmcp-pinned-tools',
  {
    fallback: {},
  },
)

function generatePresetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    return crypto.randomUUID()
  return `preset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Read all saved presets for a specific origin.
 *
 * @param origin - URL origin (e.g. `http://localhost:5173`)
 * @returns Array of saved presets for the origin
 */
export async function getPresetsForOrigin(origin: string): Promise<ToolPreset[]> {
  if (!origin)
    return []
  const all = await presetsStorage.getValue()
  return all[origin] ?? []
}

/**
 * Create or update a saved preset for an origin.
 *
 * @param input - Preset fields to save
 * @returns The persisted preset record
 */
export async function savePreset(input: SavePresetInput): Promise<ToolPreset> {
  const all = await presetsStorage.getValue()
  const list = [
    ...(all[input.origin] ?? []),
  ]
  const now = Date.now()

  const existingIndex = input.id
    ? list.findIndex(item => item.id === input.id)
    : -1
  const prev = existingIndex >= 0
    ? list[existingIndex]
    : undefined
  let saved: ToolPreset

  const plainArgs = (safeSerialize(input.args ?? {}) as Record<string, unknown>) ?? {}

  if (prev) {
    saved = {
      ...prev,
      toolName: input.toolName,
      label: input.label.trim() || input.toolName,
      args: plainArgs,
      pinned: input.pinned ?? prev.pinned,
      updatedAt: now,
    }
    list[existingIndex] = saved
  }
  else {
    saved = {
      id: input.id ?? generatePresetId(),
      origin: input.origin,
      toolName: input.toolName,
      label: input.label.trim() || input.toolName,
      args: plainArgs,
      pinned: input.pinned ?? true,
      createdAt: now,
      updatedAt: now,
    }
    list.unshift(saved)
  }

  await presetsStorage.setValue({
    ...all,
    [input.origin]: list,
  })
  return saved
}

/**
 * Delete a saved preset by ID for a given origin.
 *
 * @param origin - Site origin
 * @param presetId - Preset ID to remove
 */
export async function deletePreset(origin: string, presetId: string): Promise<void> {
  const all = await presetsStorage.getValue()
  const list = all[origin] ?? []
  const next = list.filter(item => item.id !== presetId)
  await presetsStorage.setValue({
    ...all,
    [origin]: next,
  })
}

/**
 * Toggle the pinned state of a saved preset.
 *
 * @param origin - Site origin
 * @param presetId - Preset ID to toggle
 */
export async function togglePresetPin(origin: string, presetId: string): Promise<void> {
  const all = await presetsStorage.getValue()
  const list = all[origin] ?? []
  const next = list.map(item =>
    item.id === presetId
      ? {
          ...item,
          pinned: !item.pinned,
          updatedAt: Date.now(),
        }
      : item,
  )
  await presetsStorage.setValue({
    ...all,
    [origin]: next,
  })
}

/**
 * Read pinned tool names for a given origin.
 *
 * @param origin - Site origin
 * @returns Array of pinned tool names
 */
export async function getPinnedToolsForOrigin(origin: string): Promise<string[]> {
  if (!origin)
    return []
  const all = await pinnedToolsStorage.getValue()
  return all[origin] ?? []
}

/**
 * Toggle pinning for a tool name on a given origin.
 *
 * @param origin - Site origin
 * @param toolName - Tool name to pin or unpin
 * @returns Updated array of pinned tool names
 */
export async function toggleToolPin(origin: string, toolName: string): Promise<string[]> {
  if (!origin)
    return []
  const all = await pinnedToolsStorage.getValue()
  const current = all[origin] ?? []
  const exists = current.includes(toolName)
  const next = exists
    ? current.filter(name => name !== toolName)
    : [toolName, ...current]
  await pinnedToolsStorage.setValue({
    ...all,
    [origin]: next,
  })
  return next
}
