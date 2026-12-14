import { installWebMcpRuntime } from '~/features/webmcp/main-world-runtime'

export default defineContentScript({
  matches: ['<all_urls>'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    installWebMcpRuntime(window, document)
  },
})
