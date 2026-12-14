/**
 * Recorded execution entry displayed in the Side Panel logs tab.
 */
export interface ExecutionLog {
  id: string
  origin: string
  toolName: string
  presetLabel?: string
  args: Record<string, unknown>
  ok: boolean
  result?: unknown
  error?: string
  durationMs: number
  executedAt: number
}
