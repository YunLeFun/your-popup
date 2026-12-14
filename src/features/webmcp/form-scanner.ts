import type { JsonSchemaObject, JsonSchemaProperty, SerializableTool } from './types'

const IGNORED_INPUT_TYPES = new Set([
  'submit',
  'button',
  'reset',
  'image',
  'file',
  'password',
  'hidden',
])

function getFieldDescription(doc: Document, el: HTMLElement): string | undefined {
  const id = el.getAttribute('id')
  if (id) {
    const labels = doc.querySelectorAll('label')
    for (const label of labels) {
      if (label.getAttribute('for') === id) {
        const text = label.textContent?.trim()
        if (text)
          return text
      }
    }
  }

  const parentLabel = el.closest('label')
  if (parentLabel) {
    const text = parentLabel.textContent?.trim()
    if (text)
      return text
  }

  return el.getAttribute('aria-label')?.trim()
    || el.getAttribute('title')?.trim()
    || el.getAttribute('placeholder')?.trim()
    || undefined
}

function getFormControls(form: HTMLFormElement): Array<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> {
  return Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea'))
    .filter((control) => {
      if (control.disabled)
        return false
      const name = control.getAttribute('name')?.trim()
      if (!name)
        return false
      if (control instanceof HTMLInputElement && IGNORED_INPUT_TYPES.has(control.type.toLowerCase()))
        return false
      return true
    })
}

function parseNumericAttr(value: string | null): number | undefined {
  if (value === null || value.trim() === '')
    return undefined
  const num = Number(value)
  return Number.isFinite(num)
    ? num
    : undefined
}

function buildFormSchema(doc: Document, form: HTMLFormElement): JsonSchemaObject {
  const properties: Record<string, JsonSchemaProperty> = {}
  const required = new Set<string>()
  const radioGroups = new Map<string, { values: string[], description?: string, required: boolean, defaultValue?: string }>()

  for (const control of getFormControls(form)) {
    const name = control.getAttribute('name')!.trim()
    const isRequired = control.hasAttribute('required')
    const description = getFieldDescription(doc, control)

    if (control instanceof HTMLInputElement && control.type.toLowerCase() === 'radio') {
      const existing = radioGroups.get(name) ?? {
        values: [],
        description,
        required: false,
      }
      if (control.value)
        existing.values.push(control.value)
      if (isRequired)
        existing.required = true
      if (!existing.description && description)
        existing.description = description
      if (control.hasAttribute('checked'))
        existing.defaultValue = control.getAttribute('value') ?? control.value
      radioGroups.set(name, existing)
      continue
    }

    if (isRequired)
      required.add(name)

    if (control instanceof HTMLSelectElement) {
      const options = Array.from(control.options)
        .map(opt => opt.value)
        .filter(val => val !== '')
      const prop: JsonSchemaProperty = {
        type: 'string',
        description,
      }
      if (options.length > 0)
        prop.enum = options
      const selectedDefault = Array.from(control.options).find(opt => opt.hasAttribute('selected'))?.value
      if (selectedDefault)
        prop.default = selectedDefault
      properties[name] = prop
      continue
    }

    if (control instanceof HTMLTextAreaElement) {
      const prop: JsonSchemaProperty = {
        type: 'string',
        description,
      }
      const staticText = control.textContent?.trim()
      if (staticText)
        prop.default = staticText
      properties[name] = prop
      continue
    }

    const inputType = control.type.toLowerCase()
    if (inputType === 'checkbox') {
      properties[name] = {
        type: 'boolean',
        description,
        default: control.hasAttribute('checked'),
      }
    }
    else if (inputType === 'number' || inputType === 'range') {
      const prop: JsonSchemaProperty = {
        type: 'number',
        description,
      }
      const min = parseNumericAttr(control.getAttribute('min'))
      const max = parseNumericAttr(control.getAttribute('max'))
      if (min !== undefined)
        prop.minimum = min
      if (max !== undefined)
        prop.maximum = max
      const staticNum = parseNumericAttr(control.getAttribute('value'))
      if (staticNum !== undefined)
        prop.default = staticNum
      properties[name] = prop
    }
    else {
      const prop: JsonSchemaProperty = {
        type: 'string',
        description,
      }
      const staticAttrVal = control.getAttribute('value')
      if (staticAttrVal)
        prop.default = staticAttrVal
      properties[name] = prop
    }
  }

  for (const [name, group] of radioGroups.entries()) {
    if (group.required)
      required.add(name)
    properties[name] = {
      type: 'string',
      description: group.description,
      enum: group.values.length > 0
        ? group.values
        : undefined,
      default: group.defaultValue,
    }
  }

  return {
    type: 'object',
    properties,
    required: required.size > 0
      ? Array.from(required)
      : undefined,
  }
}

/**
 * Scan the document for declarative HTML forms annotated with `toolname` and `tooldescription`.
 *
 * Performs a strictly read-only inspection so it never mutates host DOM.
 * Forms missing a non-empty `tooldescription` are skipped to match the WebMCP declarative spec.
 *
 * @param doc - Target Document to scan
 * @returns Array of serializable WebMCP tools derived from forms
 */
export function scanDeclarativeFormTools(doc: Document): SerializableTool[] {
  const forms = Array.from(doc.querySelectorAll<HTMLFormElement>('form[toolname]'))
  const seenNames = new Set<string>()
  const tools: SerializableTool[] = []

  for (const form of forms) {
    const toolName = form.getAttribute('toolname')?.trim()
    const description = form.getAttribute('tooldescription')?.trim()
    if (!toolName || !description || seenNames.has(toolName))
      continue

    seenNames.add(toolName)
    tools.push({
      name: toolName,
      description,
      inputSchema: buildFormSchema(doc, form),
      source: 'declarative-form',
      autoSubmit: form.hasAttribute('toolautosubmit'),
    })
  }

  return tools
}

function findDeclarativeForm(doc: Document, toolName: string): HTMLFormElement | undefined {
  const forms = doc.querySelectorAll<HTMLFormElement>('form[toolname]')
  for (const form of forms) {
    const name = form.getAttribute('toolname')?.trim()
    const desc = form.getAttribute('tooldescription')?.trim()
    if (name === toolName && desc)
      return form
  }
  return undefined
}

function dispatchControlEvents(control: HTMLElement): void {
  control.dispatchEvent(new Event('input', { bubbles: true }))
  control.dispatchEvent(new Event('change', { bubbles: true }))
}

/**
 * Populate (and auto-submit when `toolautosubmit` is present) a declarative `<form toolname="...">`.
 *
 * When `toolautosubmit` is absent, preserves the manual submission contract by filling controls,
 * focusing the submit button if present, and reporting `filled-manual-submit` instead of forcing submission.
 *
 * @param doc - Target Document containing the form
 * @param toolName - Matching `toolname` attribute value
 * @param args - Argument map keyed by control `name`
 * @returns WebMCP-shaped text result describing the populated or submitted form state
 */
export async function executeDeclarativeFormTool(
  doc: Document,
  toolName: string,
  args: Record<string, unknown>,
): Promise<{ content: Array<{ type: 'text', text: string }> }> {
  const form = findDeclarativeForm(doc, toolName)
  if (!form)
    throw new Error(`Declarative form tool "${toolName}" not found in document`)

  const controls = getFormControls(form)
  const applied: Record<string, unknown> = {}

  for (const control of controls) {
    const name = control.getAttribute('name')!.trim()
    if (!Object.hasOwn(args, name))
      continue

    const value = args[name]
    if (control instanceof HTMLInputElement && control.type.toLowerCase() === 'checkbox') {
      control.checked = Boolean(value)
      applied[name] = control.checked
      dispatchControlEvents(control)
    }
    else if (control instanceof HTMLInputElement && control.type.toLowerCase() === 'radio') {
      const shouldCheck = String(value) === control.value
      if (control.checked !== shouldCheck) {
        control.checked = shouldCheck
        if (shouldCheck)
          dispatchControlEvents(control)
      }
      if (shouldCheck)
        applied[name] = control.value
    }
    else {
      control.value = value === undefined || value === null
        ? ''
        : String(value)
      applied[name] = control.value
      dispatchControlEvents(control)
    }
  }

  if (typeof form.checkValidity === 'function' && !form.checkValidity()) {
    form.reportValidity?.()
    throw new Error(`Form "${toolName}" failed HTML constraint validation`)
  }

  const autoSubmit = form.hasAttribute('toolautosubmit')
  if (!autoSubmit) {
    const submitBtn = form.querySelector<HTMLElement>('button[type="submit"], button:not([type]), input[type="submit"]')
    submitBtn?.focus?.()
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            status: 'filled-manual-submit',
            form: toolName,
            values: applied,
            note: 'Form populated. Submit manually (toolautosubmit is not set).',
          }),
        },
      ],
    }
  }

  const submitState: { event?: Event } = {}
  const onSubmitCapture = (event: Event): void => {
    submitState.event = event
  }
  form.addEventListener('submit', onSubmitCapture, { once: true })

  try {
    if (typeof form.requestSubmit === 'function')
      form.requestSubmit()
    else
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  }
  finally {
    form.removeEventListener('submit', onSubmitCapture)
  }

  if (!submitState.event)
    throw new Error(`Form "${toolName}" submission was blocked before dispatch`)

  // Read defaultPrevented after dispatch completes so delegated document listeners are observed
  const submitCancelled = submitState.event.defaultPrevented

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify({
          status: submitCancelled ? 'submitted-handled' : 'submitted',
          form: toolName,
          values: applied,
        }),
      },
    ],
  }
}
