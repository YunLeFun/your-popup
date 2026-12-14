# Your Popup — WebMCP Action Runner & Inspector

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/kjadfoikckkkbdnkkfglbpbemiajbnfl)](https://chrome.google.com/webstore/detail/your-popup/kjadfoikckkkbdnkkfglbpbemiajbnfl)

<p align="center">
<a href="https://github.com/YunLeFun/your-popup/blob/main/README.md">English</a> | <b>简体中文</b>
</p>

> 将网页注册的 **WebMCP** 工具（`document.modelContext` / `<form toolname>`）自动变成浏览器扩展 Popup 快捷按钮与侧边栏调试面板 —— **无需开启实验性 Flag**，基于 [WXT](https://wxt.dev/)、Vue 3 与 UnoCSS 构建。

<p align="center">
  <img src="./docs/store/screenshot-1-popup-runner.png" alt="Your Popup 快捷按钮面板" width="760" />
</p>
<p align="center">
  <img src="./docs/store/screenshot-2-sidepanel-inspector.png" alt="Your Popup 侧边栏调试器" width="375" />
  <img src="./docs/store/screenshot-3-presets-logs.png" alt="预设与执行日志" width="375" />
</p>

## 为什么做 Your Popup？

Google 官方的 WebMCP Inspector 侧重于配合 `#enable-webmcp-testing` Flag 验证协议与 AI Agent 调用；而 **Your Popup** 面向**日常开发调试**，把页面暴露的 WebMCP 能力变成浏览器右上角的「快捷指令面板」：

- **零 Flag 开箱即用 + 与原生 WebMCP 零冲突共存**：
  - 在未开启实验 Flag 的普通 Chrome / Edge / Firefox 中，自动提供符合规范的 `document.modelContext`（并兼容 `navigator.modelContext`）Polyfill，业务代码按标准注册即可立即使用；
  - 当检测到浏览器已存在原生 `document.modelContext` / `modelContextTesting` 时，仅做透明旁路监听而不替换原生对象，并将执行委托给 `modelContextTesting.executeTool`，与 Chrome DevTools 和官方 Inspector 完全同步。
- **支持声明式 HTML 表单**：
  - 自动只读扫描 `<form toolname="..." tooldescription="...">`，根据表单控件生成 JSON Schema，点击后自动填值并触发提交。
- **Popup 极速触发 + Side Panel 完整调试**：
  - **Popup**：主打「一秒速点」—— 无参 Tool 一键直触、置顶常用 Tool、把带参 Tool 保存成命名 **Preset**（例如把一个 `update_user_profile` 存成「切管理员」「切 VIP」「重置」多个一键按钮）。
  - **Side Panel**：根据 `inputSchema` 自动生成表单、保存/管理 Preset、查看格式化或 Raw JSON 返回值与执行耗时日志。

## 在项目中接入

业务项目**无需安装任何私有 SDK**，直接使用标准 WebMCP API（可仅在 `import.meta.env.DEV` 下注册）：

```ts
if (import.meta.env.DEV && document.modelContext) {
  await document.modelContext.registerTool({
    name: 'mock_admin_user',
    description: '将当前会话切换为管理员角色',
    inputSchema: {
      type: 'object',
      properties: {
        role: { type: 'string', enum: ['admin', 'editor', 'viewer'] },
        isVip: { type: 'boolean', default: true },
      },
      required: ['role'],
    },
    execute: async ({ role, isVip }) => {
      // 在这里直接调用应用内部 store 或状态重置逻辑
      return {
        content: [{ type: 'text', text: `Switched to ${role} (VIP: ${isVip})` }],
      }
    },
  })
}
```

也可以直接用声明式 HTML 表单：

```html
<form toolname="search_catalog" tooldescription="按关键词和分类搜索商品">
  <input name="query" type="text" required />
  <select name="category">
    <option value="all">全部</option>
    <option value="books">图书</option>
  </select>
  <button type="submit">搜索</button>
</form>
```

## 本地开发与构建

```bash
pnpm install

# 启动 WXT 开发模式（Chrome MV3 + HMR）
pnpm dev

# 启动 Firefox 开发模式
pnpm dev:firefox

# 启动交互式 WebMCP Playground Demo
pnpm demo
```

### 检查与打包

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm build:firefox
pnpm build:demo
```

构建产物位于 `.output/chrome-mv3/` 与 `.output/firefox-mv2/`，执行 `pnpm zip` / `pnpm zip:firefox` 可打包发布压缩包。

## 目录结构

- `src/entrypoints/webmcp-main.content.ts` — `MAIN` 世界（`document_start`）运行时：负责无冲突代理/Polyfill 与 `<form toolname>` 扫描。
- `src/entrypoints/bridge.content.ts` — `ISOLATED` 世界消息桥：校验 `window.postMessage` 并通过 `@webext-core/messaging` 与扩展通信。
- `src/entrypoints/background.ts` — 管理单 Tab 工具快照缓存与扩展图标角标计数。
- `src/entrypoints/popup/` — 快捷按钮与 Preset 面板。
- `src/entrypoints/sidepanel/` — 完整 Side Panel Inspector（Tools / Presets / Logs）。

## 隐私政策与商店上架资料

所有工具探测、预设与执行日志均仅保存在本地浏览器中，不上传任何数据。详见 [隐私政策](./PRIVACY.md) 与 [Chrome Web Store 上架指南](./docs/store/chrome-web-store.md)。
