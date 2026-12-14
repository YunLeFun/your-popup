import { describe, expect, it } from 'vitest'
import {
  buildDefaultArgs,
  getSchemaProperties,
  hasRequiredParams,
  isZeroArgTool,
  normalizeSchema,
  safeSerialize,
  validateArgs,
} from './schema'

describe('webmcp schema utilities', () => {
  it('normalizes JSON string and object schemas', () => {
    const fromJson = normalizeSchema(JSON.stringify({
      type: 'object',
      properties: {
        role: {
          type: 'string',
          enum: ['admin', 'user'],
        },
      },
      required: ['role'],
    }))

    expect(fromJson).toEqual({
      type: 'object',
      properties: {
        role: {
          type: 'string',
          enum: ['admin', 'user'],
        },
      },
      required: ['role'],
      additionalProperties: undefined,
    })

    expect(normalizeSchema('{invalid json')).toBeUndefined()
    expect(normalizeSchema(null)).toBeUndefined()

    const reactiveSchema = new Proxy({
      type: 'object',
      properties: new Proxy({
        query: { type: 'string' },
      }, {}),
    }, {})
    const cloned = normalizeSchema(reactiveSchema)
    expect(() => structuredClone(cloned)).not.toThrow()
  })

  it('detects zero-arg and required-param schemas', () => {
    expect(isZeroArgTool(undefined)).toBe(true)
    expect(isZeroArgTool({ type: 'object', properties: {} })).toBe(true)
    expect(isZeroArgTool({
      type: 'object',
      properties: {
        q: { type: 'string' },
      },
    })).toBe(false)

    expect(hasRequiredParams({
      type: 'object',
      properties: {
        q: { type: 'string' },
      },
    })).toBe(false)
    expect(hasRequiredParams({
      type: 'object',
      properties: {
        q: { type: 'string' },
      },
      required: ['q'],
    })).toBe(true)
  })

  it('builds defaults and validates arguments', () => {
    const schema = {
      type: 'object',
      properties: {
        role: {
          type: 'string',
          enum: ['admin', 'viewer'],
        },
        count: {
          type: 'integer',
          minimum: 1,
          maximum: 10,
          default: 3,
        },
        active: { type: 'boolean' },
        tag: { type: 'string' },
      },
      required: ['role', 'tag'],
    }

    expect(getSchemaProperties(schema)).toHaveLength(4)
    expect(buildDefaultArgs(schema)).toEqual({
      role: 'admin',
      count: 3,
      active: false,
      tag: '',
    })

    expect(validateArgs(schema, {
      role: 'admin',
      count: 5,
      active: true,
      tag: 'vip',
    })).toEqual([])
    expect(validateArgs(schema, { role: 'guest', count: 1.5, tag: '' })).toEqual([
      '"role" must be one of: admin, viewer',
      '"count" must be an integer',
      '"tag" is required',
    ])
  })

  it('safely serializes circular objects, errors, bigints, maps, sets, and DOM nodes', () => {
    const circular: Record<string, unknown> = { name: 'root' }
    circular.self = circular

    const err = new Error('boom')
    const div = document.createElement('div')
    const date = new Date('2026-01-01T00:00:00.000Z')

    const serialized = safeSerialize({
      circular,
      err,
      big: 42n,
      date,
      node: div,
      fn: function demoFn() {},
      map: new Map([
        ['a', 1],
      ]),
      set: new Set(['x', 'y']),
    }) as Record<string, unknown>

    expect((serialized.circular as Record<string, unknown>).self).toBe('[Circular]')
    expect((serialized.err as Record<string, unknown>).message).toBe('boom')
    expect(serialized.big).toBe('42n')
    expect(serialized.date).toBe('2026-01-01T00:00:00.000Z')
    expect(serialized.node).toBe('[DOMNode: DIV]')
    const demoFn = (): void => {}
    expect('fn' in serialized).toBe(false)
    expect(safeSerialize(demoFn)).toBe('[Function: demoFn]')
    expect(serialized.map).toEqual([
      ['a', 1],
    ])
    expect(serialized.set).toEqual(['x', 'y'])
  })
})
