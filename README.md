# Your Popup — WebMCP Action Runner & Inspector

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/kjadfoikckkkbdnkkfglbpbemiajbnfl)](https://chrome.google.com/webstore/detail/your-popup/kjadfoikckkkbdnkkfglbpbemiajbnfl)

<p align="center">
<b>English</b> | <a href="https://github.com/YunLeFun/your-popup/blob/main/README.zh-CN.md">简体中文</a>
</p>

> Turn page-registered **WebMCP** tools (`document.modelContext` / `<form toolname>`) into 1-click browser popup buttons and a full Side Panel inspector — **zero flags required**, built with [WXT](https://wxt.dev/), Vue 3, and UnoCSS.

<p align="center">
  <img src="./docs/store/screenshot-1-popup-runner.png" alt="Your Popup Quick Runner" width="760" />
</p>
<p align="center">
  <img src="./docs/store/screenshot-2-sidepanel-inspector.png" alt="Your Popup Side Panel Inspector" width="375" />
  <img src="./docs/store/screenshot-3-presets-logs.png" alt="Presets and Execution Logs" width="375" />
</p>

## Why Your Popup?

Official WebMCP inspectors focus on testing protocol compliance with browser flags (`#enable-webmcp-testing`) and LLM loops. **Your Popup** is built for **developers** who want a Stream Deck-style quick action panel right in the browser:

- **Zero-Flag Polyfill + Native Coexistence**:
  - Works out of the box in standard Chrome, Edge, and Firefox by providing a spec-aligned `document.modelContext` (and `navigator.modelContext`) polyfill.
  - When Chrome's native WebMCP (`document.modelContext` / `modelContextTesting`) is active, Your Popup wraps registration calls transparently without overwriting native objects and delegates execution to `modelContextTesting.executeTool` so DevTools & official inspectors stay synchronized.
- **Declarative HTML Form Discovery**:
  - Automatically scans `<form toolname="..." tooldescription="...">` elements via read-only `MutationObserver` and derives JSON Schemas from form controls.
- **Popup Quick Runner + Side Panel Inspector**:
  - **Popup**: 1-click execution for zero-arg tools, pinned tools, and saved parameter **Presets** (e.g. turn a single `update_user_profile` tool into "Admin", "VIP", and "Reset" buttons).
  - **Side Panel**: Auto-generated `SchemaForm`, preset creation/pinning, structured `ResultViewer`, and per-origin execution logs.

## Usage in Your App

No proprietary SDK needed — register standard WebMCP tools in your web app (or only in `import.meta.env.DEV`):

```ts
if (import.meta.env.DEV && document.modelContext) {
  await document.modelContext.registerTool({
    name: 'mock_admin_user',
    description: 'Switch current session to an admin user',
    inputSchema: {
      type: 'object',
      properties: {
        role: { type: 'string', enum: ['admin', 'editor', 'viewer'] },
        isVip: { type: 'boolean', default: true },
      },
      required: ['role'],
    },
    execute: async ({ role, isVip }) => {
      // Trigger internal app store / state updates here
      return {
        content: [{ type: 'text', text: `Switched to ${role} (VIP: ${isVip})` }],
      }
    },
  })
}
```

Or expose a standard HTML form declaratively:

```html
<form toolname="search_catalog" tooldescription="Search catalog items">
  <input name="query" type="text" required />
  <select name="category">
    <option value="all">All</option>
    <option value="books">Books</option>
  </select>
  <button type="submit">Search</button>
</form>
```

## Development

```bash
pnpm install

# Start WXT dev server (Chrome MV3 with HMR)
pnpm dev

# Start Firefox dev server
pnpm dev:firefox

# Start the interactive WebMCP playground demo
pnpm demo
```

### Verification & Build

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm build:firefox
pnpm build:demo
```

Built artifacts are emitted to `.output/chrome-mv3/` and `.output/firefox-mv2/` (or `pnpm zip` / `pnpm zip:firefox` for packaged `.zip` archives).

## Architecture

- `src/entrypoints/webmcp-main.content.ts` — `MAIN` world (`document_start`) runtime installing the zero-conflict tap/polyfill and `<form toolname>` observer.
- `src/entrypoints/bridge.content.ts` — `ISOLATED` world content bridge validating `window.postMessage` traffic and relaying via `@webext-core/messaging`.
- `src/entrypoints/background.ts` — Per-tab snapshot cache and action badge counter.
- `src/entrypoints/popup/` — Quick action buttons, presets, and compact parameter runner.
- `src/entrypoints/sidepanel/` — Full WebMCP Inspector with `Tools`, `Presets`, and `Logs` tabs.

## Privacy & Store Info

All tool inspection, presets, and execution logs stay 100% local in your browser. See the [Privacy Policy](./PRIVACY.md) and [Chrome Web Store Listing Guide](./docs/store/chrome-web-store.md).
