# Privacy Policy / 隐私政策

Last updated: 2026-12-14

## English

**Your Popup** is an open-source browser extension built for developers to discover and manually trigger WebMCP tools (`document.modelContext` / `<form toolname>`) on the active webpage.

1. **No Data Collection or External Transmission**: Your Popup does **not** collect, track, sell, or transmit your browsing history, page contents, credentials, tool inputs, or execution results to any external server or third-party service.
2. **Background Tool Discovery & Sensitive Input Exclusion**: Content scripts run locally in the active tab to detect `document.modelContext` tool definitions and non-sensitive declarative `<form toolname>` metadata (`password` and `hidden` fields and live user-typed form values are excluded from discovery).
3. **Local Browser Storage**:
   - Discovered tool metadata (names, descriptions, input schemas) for open tabs is temporarily cached in memory and `chrome.storage.session` so the extension badge and Inspector stay responsive, and is cleared when tabs navigate or close.
   - User-saved tool argument presets, pinned tools, and the most recent 50 execution logs (including origin, tool name, submitted arguments, and returned output) are stored locally in `chrome.storage.local` until cleared by the user.
4. **Tool Execution**: When you explicitly click Run/Execute on a tool or preset in the Popup or Side Panel, the entered arguments are passed locally to that page's registered WebMCP callback or declarative form on the active tab.
5. **Permissions Explained**:
   - `tabs`: Reads active tab URL origin and lifecycle events so saved presets stay strictly isolated per origin and the badge/Inspector stay synced with the active tab.
   - `storage`: Persists local presets, pinned tools, execution logs, and per-tab session snapshots.
   - `sidePanel`: Renders the full WebMCP Inspector alongside the active page without obstructing page content.
   - Host access (`<all_urls>`): Allows developers to test WebMCP tools across arbitrary local development servers and live websites.

For questions or audits, inspect the source code at https://github.com/YunLeFun/your-popup.

---

## 简体中文

**Your Popup** 是一款面向开发者的开源浏览器扩展，用于在当前网页中发现并手动触发页面注册的 WebMCP 工具（`document.modelContext` / `<form toolname>`）。

1. **不收集、不向外部发送任何数据**：Your Popup **不会**收集、追踪、出售或向任何外部服务器与第三方服务发送您的浏览历史、网页内容、凭据、工具输入参数或执行结果。
2. **后台工具探测与敏感字段过滤**：内容脚本在本地标签页中探测 `document.modelContext` 工具定义与声明式 `<form toolname>` 结构元数据（自动排除 `password`、`hidden` 字段，且不采集用户当前实时输入到表单中的值）。
3. **本地浏览器存储**：
   - 打开的标签页所探测到的工具元数据（名称、描述、参数 Schema）会临时缓存在内存与 `chrome.storage.session` 中，用于在后台同步角标和侧边栏状态，并在标签页关闭或跳转时清理；
   - 用户主动保存的参数预设（Presets）、置顶工具以及最近 50 条执行日志（包含站点 origin、工具名称、传入参数与返回结果）仅保存在本地 `chrome.storage.local` 中，直至用户手动清除。
4. **工具执行**：仅当您在 Popup 或 Side Panel 中主动点击运行某项工具或预设时，所填写的参数才会在本地传递给当前激活标签页中对应的 WebMCP 回调或声明式表单。
5. **权限用途说明**：
   - `tabs`：用于读取当前标签页的 origin 与生命周期事件，保证各站点的预设严格隔离并同步图标角标与侧边栏。
   - `storage`：用于在本地持久化预设、置顶状态、执行日志与会话级标签页快照。
   - `sidePanel`：用于在不遮挡网页内容的情况下展示完整的 WebMCP Inspector 侧边栏。
   - `<all_urls>`：允许开发者在任意本地开发服务或线上站点中调试 WebMCP 工具。

源码完全开源，欢迎在 https://github.com/YunLeFun/your-popup 查阅。
