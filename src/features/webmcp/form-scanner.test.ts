import { beforeEach, describe, expect, it, vi } from 'vitest'
import { executeDeclarativeFormTool, scanDeclarativeFormTools } from './form-scanner'

describe('declarative form scanner', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('scans form[toolname][tooldescription] controls and skips forms missing tooldescription', () => {
    document.body.innerHTML = `
      <form toolname="search_catalog" tooldescription="Search demo products" toolautosubmit>
        <label for="q">Keyword</label>
        <input id="q" name="query" type="text" required />
        <select name="category">
          <option value="all" selected>All</option>
          <option value="books">Books</option>
        </select>
        <input name="inStock" type="checkbox" checked />
        <input name="limit" type="number" min="1" max="50" value="10" />
        <input type="radio" name="sort" value="asc" checked />
        <input type="radio" name="sort" value="desc" />
        <button type="submit">Go</button>
      </form>
      <form toolname="missing_description">
        <input name="foo" type="text" />
      </form>
      <form toolname="   " tooldescription="Empty name"></form>
    `

    const tools = scanDeclarativeFormTools(document)
    expect(tools).toHaveLength(1)
    expect(tools[0]).toMatchObject({
      name: 'search_catalog',
      description: 'Search demo products',
      source: 'declarative-form',
      autoSubmit: true,
      inputSchema: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', description: 'Keyword' },
          category: {
            type: 'string',
            enum: ['all', 'books'],
            default: 'all',
          },
          inStock: { type: 'boolean', default: true },
          limit: {
            type: 'number',
            minimum: 1,
            maximum: 50,
            default: 10,
          },
          sort: {
            type: 'string',
            enum: ['asc', 'desc'],
            default: 'asc',
          },
        },
      },
    })
  })

  it('populates controls without submitting when toolautosubmit is absent', async () => {
    document.body.innerHTML = `
      <form toolname="manual_profile" tooldescription="Fill profile form">
        <input name="username" type="text" />
        <button type="submit">Save</button>
      </form>
    `

    const form = document.querySelector('form')!
    const inputEl = form.querySelector('input[name="username"]') as HTMLInputElement
    const onSubmit = vi.fn((e: Event) => e.preventDefault())
    form.addEventListener('submit', onSubmit)

    const result = await executeDeclarativeFormTool(document, 'manual_profile', {
      username: 'yunyou',
    })

    expect(inputEl.value).toBe('yunyou')
    expect(onSubmit).not.toHaveBeenCalled()
    expect(result.content[0]?.text).toContain('"status":"filled-manual-submit"')
  })

  it('populates controls, dispatches input/change, and submits when toolautosubmit is present', async () => {
    document.body.innerHTML = `
      <form toolname="update_settings" tooldescription="Update user settings" toolautosubmit>
        <input name="username" type="text" required />
        <input name="notify" type="checkbox" />
        <select name="plan">
          <option value="free">Free</option>
          <option value="pro">Pro</option>
        </select>
        <button type="submit">Save</button>
      </form>
    `

    const form = document.querySelector('form')!
    const inputEl = form.querySelector('input[name="username"]') as HTMLInputElement
    const onInput = vi.fn()
    const onSubmit = vi.fn((e: Event) => e.preventDefault())
    inputEl.addEventListener('input', onInput)
    form.addEventListener('submit', onSubmit)

    const result = await executeDeclarativeFormTool(document, 'update_settings', {
      username: 'yunyou',
      notify: true,
      plan: 'pro',
    })

    expect(inputEl.value).toBe('yunyou')
    expect((form.querySelector('input[name="notify"]') as HTMLInputElement).checked).toBe(true)
    expect((form.querySelector('select[name="plan"]') as HTMLSelectElement).value).toBe('pro')
    expect(onInput).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(result.content[0]?.text).toContain('"username":"yunyou"')
  })

  it('throws when HTML constraint validation fails instead of reporting success', async () => {
    document.body.innerHTML = `
      <form toolname="required_form" tooldescription="Requires email" toolautosubmit>
        <input name="email" type="text" required />
        <button type="submit">Submit</button>
      </form>
    `

    await expect(
      executeDeclarativeFormTool(document, 'required_form', { email: '' }),
    ).rejects.toThrow(/validation/i)
  })

  it('excludes password/hidden inputs and ignores live user-typed form values in schema defaults', () => {
    document.body.innerHTML = `
      <form toolname="login_helper" tooldescription="Helper form">
        <input name="username" type="text" value="static-default" />
        <input name="secret" type="password" value="hunter2" />
        <input name="csrf" type="hidden" value="tok-123" />
      </form>
    `

    const input = document.querySelector('input[name="username"]') as HTMLInputElement
    input.value = 'live-typed-secret-value'

    const tools = scanDeclarativeFormTools(document)
    expect(tools).toHaveLength(1)
    expect(Object.keys(tools[0]?.inputSchema?.properties ?? {})).toEqual(['username'])
    expect(tools[0]?.inputSchema?.properties?.username?.default).toBe('static-default')
  })

  it('detects cancellation from delegated document-level submit listeners', async () => {
    document.body.innerHTML = `
      <form toolname="delegated_form" tooldescription="Delegated submit form" toolautosubmit>
        <input name="q" type="text" value="hello" />
        <button type="submit">Go</button>
      </form>
    `
    const docSubmit = (e: Event): void => {
      e.preventDefault()
    }
    document.addEventListener('submit', docSubmit)
    try {
      const result = await executeDeclarativeFormTool(document, 'delegated_form', { q: 'world' })
      expect(result.content[0]?.text).toContain('"status":"submitted-handled"')
    }
    finally {
      document.removeEventListener('submit', docSubmit)
    }
  })
})
