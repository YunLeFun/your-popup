import antfu from '@antfu/eslint-config'

export default antfu({
  vue: true,
  unocss: true,
  pnpm: false,
  ignores: [
    '.output',
    '.wxt',
    'demo/dist',
    'docs/**/*.md',
    'PRIVACY.md',
    'README.md',
    'README.zh-CN.md',
  ],
})
