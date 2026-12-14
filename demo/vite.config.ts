import Vue from '@vitejs/plugin-vue'
import { presetIcons, presetWind3 } from 'unocss'
import UnoCSS from 'unocss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    Vue(),
    UnoCSS({
      presets: [
        presetWind3(),
        presetIcons({
          scale: 1.1,
          extraProperties: {
            'display': 'inline-block',
            'vertical-align': 'middle',
          },
        }),
      ],
    }),
  ],
})
