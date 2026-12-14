/**
 * Saved named argument preset for a WebMCP tool scoped to a site origin.
 */
export interface ToolPreset {
  id: string
  origin: string
  toolName: string
  label: string
  args: Record<string, unknown>
  pinned: boolean
  createdAt: number
  updatedAt: number
}

export interface SavePresetInput {
  id?: string
  origin: string
  toolName: string
  label: string
  args: Record<string, unknown>
  pinned?: boolean
}
