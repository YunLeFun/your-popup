import { defineConfig } from 'wxt'

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-vue', '@wxt-dev/unocss'],
  manifest: ({ browser }) => {
    const permissions = ['storage', 'tabs']
    if (browser !== 'firefox')
      permissions.push('sidePanel')

    return {
      name: 'Your Popup',
      description: 'WebMCP Action Runner & Inspector — turn page-registered WebMCP tools into 1-click popup buttons and a side panel debugger.',
      permissions,
      ...(browser === 'firefox'
        ? {
            browser_specific_settings: {
              gecko: {
                strict_min_version: '128.0',
                data_collection_permissions: {
                  required: ['none'],
                },
              },
            },
          }
        : {}),
      icons: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
      action: {
        default_icon: {
          16: 'icon/16.png',
          32: 'icon/32.png',
          48: 'icon/48.png',
          128: 'icon/128.png',
        },
        default_title: 'Your Popup — WebMCP Runner',
      },
    }
  },
})
