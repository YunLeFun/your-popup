import type { Ref } from 'vue'
import type { ExecutionLog } from '../types'
import { computed, onMounted, onScopeDispose, ref } from 'vue'
import { clearExecutionLogs, executionLogsStorage } from '../storage'

/**
 * Reactive composable providing WebMCP execution history logs.
 *
 * @param origin - Optional reactive origin used for scoping logs to the active site
 */
export function useExecutionLogs(origin?: Ref<string>) {
  const allLogs = ref<ExecutionLog[]>([])
  let unwatch: (() => void) | undefined

  const originLogs = computed<ExecutionLog[]>(() => {
    if (!origin?.value)
      return allLogs.value
    return allLogs.value.filter(item => item.origin === origin.value)
  })

  onMounted(async () => {
    allLogs.value = await executionLogsStorage.getValue()
    unwatch = executionLogsStorage.watch((next) => {
      allLogs.value = next ?? []
    })
  })

  onScopeDispose(() => {
    unwatch?.()
  })

  return {
    allLogs,
    originLogs,
    clearLogs: (targetOrigin?: string) => clearExecutionLogs(targetOrigin),
  }
}
