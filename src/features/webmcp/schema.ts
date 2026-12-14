import type { JsonSchemaObject, JsonSchemaProperty } from './types'

export interface SchemaPropertyEntry {
  key: string
  schema: JsonSchemaProperty
  required: boolean
}

/**
 * Normalize raw schema objects (or JSON-encoded schemas from `modelContextTesting`) into a safe object shape.
 *
 * @param rawSchema - Raw JSON Schema object or JSON string
 * @returns Normalized schema object or undefined when absent/invalid
 */
export function normalizeSchema(rawSchema?: string | JsonSchemaObject | null): JsonSchemaObject | undefined {
  if (!rawSchema)
    return undefined

  let parsed: unknown = rawSchema
  if (typeof rawSchema === 'string') {
    try {
      parsed = JSON.parse(rawSchema)
    }
    catch {
      return undefined
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return undefined

  const candidate = parsed as Record<string, unknown>
  const properties = candidate.properties && typeof candidate.properties === 'object' && !Array.isArray(candidate.properties)
    ? (safeSerialize(candidate.properties) as Record<string, JsonSchemaProperty>)
    : undefined

  const required = Array.isArray(candidate.required)
    ? candidate.required.filter((item): item is string => typeof item === 'string')
    : undefined

  return {
    type: typeof candidate.type === 'string'
      ? candidate.type
      : 'object',
    properties,
    required,
    additionalProperties: typeof candidate.additionalProperties === 'boolean'
      ? candidate.additionalProperties
      : undefined,
  }
}

/**
 * Extract ordered schema properties with their required flags.
 *
 * @param schema - Normalized or raw input schema
 * @returns List of property descriptors
 */
export function getSchemaProperties(schema?: JsonSchemaObject): SchemaPropertyEntry[] {
  const normalized = normalizeSchema(schema)
  if (!normalized?.properties)
    return []

  const requiredSet = new Set(normalized.required ?? [])
  return Object.entries(normalized.properties).map(([key, prop]) => ({
    key,
    schema: prop ?? {},
    required: requiredSet.has(key),
  }))
}

/**
 * Check whether a tool takes zero declared input properties.
 *
 * @param schema - Tool input schema
 * @returns True if the tool has no input parameters
 */
export function isZeroArgTool(schema?: JsonSchemaObject): boolean {
  return getSchemaProperties(schema).length === 0
}

/**
 * Check whether a tool declares at least one required input parameter.
 *
 * @param schema - Tool input schema
 * @returns True if at least one required parameter exists
 */
export function hasRequiredParams(schema?: JsonSchemaObject): boolean {
  return getSchemaProperties(schema).some(entry => entry.required)
}

/**
 * Build initial form argument values from a tool's input schema.
 *
 * @param schema - Tool input schema
 * @returns Pre-populated arguments object
 */
export function buildDefaultArgs(schema?: JsonSchemaObject): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const { key, schema: prop, required } of getSchemaProperties(schema)) {
    if (prop.default !== undefined) {
      result[key] = safeSerialize(prop.default)
      continue
    }

    if (Array.isArray(prop.enum) && prop.enum.length > 0 && required) {
      result[key] = prop.enum[0]
      continue
    }

    if (prop.type === 'boolean') {
      result[key] = false
      continue
    }

    if (required) {
      if (prop.type === 'number' || prop.type === 'integer')
        result[key] = prop.minimum ?? 0
      else if (prop.type === 'array')
        result[key] = []
      else if (prop.type === 'object')
        result[key] = {}
      else
        result[key] = ''
    }
  }
  return result
}

/**
 * Validate argument values against a WebMCP JSON Schema.
 *
 * @param schema - Tool input schema
 * @param args - Candidate arguments object
 * @returns Array of human-readable validation error messages (empty when valid)
 */
export function validateArgs(schema: JsonSchemaObject | undefined, args: Record<string, unknown>): string[] {
  const errors: string[] = []
  const entries = getSchemaProperties(schema)

  for (const { key, schema: prop, required } of entries) {
    const value = args[key]
    const isEmpty = value === undefined || value === null || (typeof value === 'string' && value.trim() === '')

    if (required && (value === undefined || value === null || (prop.type !== 'boolean' && typeof value === 'string' && value === ''))) {
      errors.push(`"${key}" is required`)
      continue
    }

    if (isEmpty && prop.type !== 'boolean')
      continue

    if (Array.isArray(prop.enum) && prop.enum.length > 0 && !prop.enum.includes(value as string | number | boolean)) {
      errors.push(`"${key}" must be one of: ${prop.enum.join(', ')}`)
      continue
    }

    if (prop.type === 'number' || prop.type === 'integer') {
      if (typeof value !== 'number' || Number.isNaN(value)) {
        errors.push(`"${key}" must be a valid number`)
        continue
      }
      if (prop.type === 'integer' && !Number.isInteger(value))
        errors.push(`"${key}" must be an integer`)
      if (prop.minimum !== undefined && value < prop.minimum)
        errors.push(`"${key}" must be >= ${prop.minimum}`)
      if (prop.maximum !== undefined && value > prop.maximum)
        errors.push(`"${key}" must be <= ${prop.maximum}`)
    }
    else if (prop.type === 'boolean' && value !== undefined && typeof value !== 'boolean') {
      errors.push(`"${key}" must be a boolean`)
    }
    else if (prop.type === 'array' && value !== undefined && !Array.isArray(value)) {
      errors.push(`"${key}" must be an array`)
    }
    else if (prop.type === 'object' && value !== undefined && (typeof value !== 'object' || Array.isArray(value))) {
      errors.push(`"${key}" must be an object`)
    }
  }

  return errors
}

/**
 * Convert an arbitrary JavaScript value into a structured-cloneable, JSON-safe representation.
 *
 * Prevents `DataCloneError` when sending tool schemas or return values across `window.postMessage`.
 *
 * @param value - Any value to serialize
 * @param seen - Internal cycle tracker
 * @param depth - Current recursion depth
 * @returns Clone-safe representation
 */
export function safeSerialize(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
  if (value === null || value === undefined)
    return value

  const valueType = typeof value
  if (valueType === 'string' || valueType === 'boolean')
    return value
  if (valueType === 'number') {
    return Number.isFinite(value)
      ? value
      : String(value)
  }
  if (valueType === 'bigint')
    return `${value.toString()}n`
  if (valueType === 'symbol')
    return value.toString()
  if (valueType === 'function') {
    return `[Function${(value as { name?: string }).name
      ? `: ${(value as { name: string }).name}`
      : ''}]`
  }

  if (depth >= 10)
    return '[MaxDepth]'

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    }
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? 'Invalid Date'
      : value.toISOString()
  }

  if (value instanceof RegExp)
    return value.toString()

  if (typeof Node !== 'undefined' && value instanceof Node)
    return `[DOMNode: ${value.nodeName}]`

  if (typeof value === 'object') {
    if (seen.has(value))
      return '[Circular]'
    seen.add(value)

    if (Array.isArray(value))
      return value.map(item => safeSerialize(item, seen, depth + 1))

    if (value instanceof Map) {
      return Array.from(value.entries()).map(([k, v]) => [
        safeSerialize(k, seen, depth + 1),
        safeSerialize(v, seen, depth + 1),
      ])
    }

    if (value instanceof Set)
      return Array.from(value.values()).map(item => safeSerialize(item, seen, depth + 1))

    const output: Record<string, unknown> = {}
    for (const [key, propVal] of Object.entries(value)) {
      if (typeof propVal === 'function' || typeof propVal === 'symbol')
        continue
      output[key] = safeSerialize(propVal, seen, depth + 1)
    }
    return output
  }

  return String(value)
}
