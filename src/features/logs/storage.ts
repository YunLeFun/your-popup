import type { ExecutionLog } from './types'
import { storage } from 'wxt/utils/storage'
import { safeSerialize } from '~/features/webmcp/schema'

const MAX_EXECUTION_LOGS = 50

/**
 * Persistent storage for recent WebMCP tool executions across tabs.
 */
export const executionLogsStorage = storage.defineItem<ExecutionLog[]>(
  'local:webmcp-execution-logs',
  {
    fallback: [],
  },
)

/**
 * Append an execution log entry and trim history to the most recent 50 items.
 *
 * @param entry - Execution log entry without ID
 * @returns The stored execution log entry
 */
export async function appendExecutionLog(entry: Omit<ExecutionLog, 'id'>): Promise<ExecutionLog> {
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `log-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  const record: ExecutionLog = {
    id,
    ...entry,
    args: (safeSerialize(entry.args ?? {}) as Record<string, unknown>) ?? {},
    result: entry.result !== undefined
      ? safeSerialize(entry.result)
      : undefined,
  }

  const current = await executionLogsStorage.getValue()
  const next = [record, ...current].slice(0, MAX_EXECUTION_LOGS)
  await executionLogsStorage.setValue(next)
  return record
}

/**
 * Clear stored execution logs, optionally scoped to a single origin.
 *
 * @param origin - Optional origin filter; clears all logs when omitted
 */
export async function clearExecutionLogs(origin?: string): Promise<void> {
  if (!origin) {
    await executionLogsStorage.setValue([])
    return
  }
  const current = await executionLogsStorage.getValue()
  await executionLogsStorage.setValue(current.filter(item => item.origin !== origin))
}
