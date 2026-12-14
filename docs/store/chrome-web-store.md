# Chrome Web Store Listing & Upload Guide

Ready-to-copy metadata, privacy disclosures, and upload assets for the Chrome Web Store Developer Dashboard (`Your Popup`).

## Upload Artifacts

- **Extension ZIP**: `.output/your-popup-0.1.0-chrome.zip` (generated via `pnpm zip`, or downloadable from the `v0.1.0` GitHub Release)
- **Screenshots (`1280×800` PNG)**:
  1. `docs/store/screenshot-1-popup-runner.png`
  2. `docs/store/screenshot-2-sidepanel-inspector.png`
  3. `docs/store/screenshot-3-presets-logs.png`
- **Icon**: `public/icon.png` (`128×128`)

---

## Store Listing Fields

- **Title**: `Your Popup`
- **Category**: `Developer Tools`
- **Language**: `English` (primary) / `Chinese (Simplified)`
- **Homepage URL**: `https://github.com/YunLeFun/your-popup`
- **Support URL**: `https://github.com/YunLeFun/your-popup/issues`
- **Privacy Policy URL**: `https://github.com/YunLeFun/your-popup/blob/main/PRIVACY.md`

### Summary (`<= 132` characters)

```text
Turn page-registered WebMCP tools (document.modelContext & forms) into 1-click popup buttons and a side panel inspector.
```
*(119 characters)*

### Description (English)

```text
Your Popup — WebMCP Action Runner & Inspector for Developers

Stop cluttering your app UI with temporary debug buttons or repeatedly typing commands in DevTools. Your Popup turns WebMCP tools registered by any webpage (via `document.modelContext.registerTool()` or declarative `<form toolname="...">`) into instant 1-click buttons in the extension Popup and a full debugger in Chrome's Side Panel.

Key Features:
• Zero-Flag Polyfill + Native Coexistence: Works out of the box in standard Chrome without experimental flags by providing a spec-aligned `document.modelContext` polyfill. When native Chrome WebMCP is enabled, Your Popup wraps registration transparently without overwriting native objects and delegates execution to native APIs so Chrome DevTools and official inspectors stay synchronized.
• 1-Click Popup Action Runner: Trigger zero-argument tools, pinned actions, and saved parameter Presets directly from the toolbar popup.
• Full Side Panel Inspector: Auto-generates typed forms from JSON Schemas (`string`, `number`, `integer`, `boolean`, `enum`, `object`, `array`), displays formatted/raw JSON results and execution timings, and records per-origin execution history.
• Origin-Isolated Presets: Save common parameter combinations (e.g. "Admin User", "Reset State") as named 1-click buttons scoped strictly to each site origin.
• Declarative HTML Form Discovery: Automatically detects `<form toolname="..." tooldescription="...">` elements (excluding sensitive `password` and `hidden` inputs) and supports both manual fill-only and `toolautosubmit` workflows.

Privacy-First:
100% local in your browser. Your Popup never collects, tracks, or transmits browsing history, page content, or tool arguments to any external server.
```

### 简介与描述（简体中文）

- **一句话简介（`<= 132` 字）**：
```text
将网页注册的 WebMCP 工具（document.modelContext 与声明式表单）一键变成浏览器 Popup 快捷按钮与侧边栏调试面板。
```

- **详细描述（简体中文）**：
```text
Your Popup — 面向开发者的 WebMCP 快捷动作面板与调试器

告别在业务页面里塞满临时调试按钮或反复在控制台敲命令。Your Popup 可以自动发现当前网页通过标准 WebMCP（`document.modelContext.registerTool()` 或声明式 `<form toolname="...">`）注册的工具，把它们渲染成浏览器右上角的一键按钮与侧边栏调试器。

核心特性：
• 零 Flag 开箱即用 + 与原生 WebMCP 零冲突：在普通 Chrome 中自动提供符合规范的 `document.modelContext` Polyfill；当浏览器开启原生 WebMCP 时仅做透明旁路监听并将执行委托给原生接口，与 Chrome DevTools 及官方 Inspector 完全同步。
• Popup 一键极速触发：无参工具、置顶动作与已保存的常用参数预设（Presets）点开即执行，不遮挡页面内容。
• Side Panel 完整调试器：根据 JSON Schema 自动生成参数表单、查看格式化或 Raw JSON 返回值及耗时、管理每个站点的本地预设与执行日志。
• 按站点严格隔离：所有预设与回放均绑定当前站点 Origin 与文档实例，安全可靠。
• 支持声明式 HTML 表单：自动扫描 `<form toolname="..." tooldescription="...">`（自动过滤 `password` 与 `hidden` 敏感字段）。

隐私承诺：
100% 本地运行，不收集也不向任何外部服务器传输浏览记录、页面内容或调试参数。
```

---

## Privacy Practices & Permission Justifications

- **Single Purpose Description**:
```text
Discover WebMCP tools registered by the active webpage and let developers trigger them from a quick popup or side panel inspector.
```

- **Host Permission (`<all_urls>`) Justification**:
```text
Developers test WebMCP tools across arbitrary local development servers (localhost ports, staging domains) and live websites. Content scripts only inspect document.modelContext and non-sensitive declarative <form toolname> metadata locally in the browser and never send page data externally.
```

- **`tabs` Justification**:
```text
Read the active tab URL origin and lifecycle status to isolate saved presets per origin and keep the action badge and side panel inspector synchronized with the active tab.
```

- **`storage` Justification**:
```text
Persist user-saved tool argument presets, pinned tools, and recent execution logs locally in chrome.storage.local, and cache per-tab discovered tool metadata temporarily in chrome.storage.session.
```

- **`sidePanel` Justification**:
```text
Display the full WebMCP tool inspector, schema form, presets manager, and execution logs in Chrome's Side Panel alongside the active webpage without obstructing page content.
```

- **Remote Code**: `No, I am not using remote code` (all Vue/TS scripts are bundled locally inside the extension package).
- **Data Usage Certification**: Check **None** — this extension does not collect or transfer user data.
