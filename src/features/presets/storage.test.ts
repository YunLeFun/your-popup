import { beforeEach, describe, expect, it } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { appendExecutionLog, clearExecutionLogs, executionLogsStorage } from '~/features/logs/storage'
import {
  deletePreset,
  getPinnedToolsForOrigin,
  getPresetsForOrigin,
  savePreset,
  togglePresetPin,
  toggleToolPin,
} from './storage'

describe('presets and execution logs storage', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('creates, updates, pins, and deletes presets scoped by origin', async () => {
    const origin = 'http://localhost:5173'
    const created = await savePreset({
      origin,
      toolName: 'update_user_profile',
      label: 'Admin Role',
      args: { role: 'admin', isVip: true },
      pinned: true,
    })

    expect(created.label).toBe('Admin Role')
    expect(await getPresetsForOrigin(origin)).toHaveLength(1)
    expect(await getPresetsForOrigin('https://other.example')).toEqual([])

    await togglePresetPin(origin, created.id)
    const afterPinToggle = await getPresetsForOrigin(origin)
    expect(afterPinToggle[0]?.pinned).toBe(false)

    await savePreset({
      id: created.id,
      origin,
      toolName: 'update_user_profile',
      label: 'Super Admin',
      args: { role: 'admin', isVip: true },
    })
    const afterUpdate = await getPresetsForOrigin(origin)
    expect(afterUpdate[0]?.label).toBe('Super Admin')

    await deletePreset(origin, created.id)
    expect(await getPresetsForOrigin(origin)).toEqual([])
  })

  it('toggles pinned tool names per origin', async () => {
    const origin = 'https://app.example.com'
    expect(await toggleToolPin(origin, 'toggle_theme')).toEqual(['toggle_theme'])
    expect(await getPinnedToolsForOrigin(origin)).toEqual(['toggle_theme'])
    expect(await toggleToolPin(origin, 'toggle_theme')).toEqual([])
  })

  it('appends execution logs up to 50 items and supports scoped clearing', async () => {
    for (let i = 0; i < 55; i++) {
      await appendExecutionLog({
        origin: i % 2 === 0
          ? 'https://a.test'
          : 'https://b.test',
        toolName: `tool_${i}`,
        args: { index: i },
        ok: true,
        result: i,
        durationMs: 2.5,
        executedAt: 1000 + i,
      })
    }

    const stored = await executionLogsStorage.getValue()
    expect(stored).toHaveLength(50)
    expect(stored[0]?.toolName).toBe('tool_54')

    await clearExecutionLogs('https://a.test')
    const afterScopedClear = await executionLogsStorage.getValue()
    expect(afterScopedClear.every(log => log.origin === 'https://b.test')).toBe(true)

    await clearExecutionLogs()
    expect(await executionLogsStorage.getValue()).toEqual([])
  })
})
