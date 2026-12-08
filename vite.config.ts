import { resolve } from 'node:path'
import { defineViteConfig } from '@slidev/types'

export default defineViteConfig({
  plugins: [
    {
      name: 'include-extra-html',
      enforce: 'post',
      config(config) {
        const simHtml = resolve(import.meta.dirname, 'sim.html')
        
        const buildOptions = config.build ??= {}
        const bundlerOptions = buildOptions.rolldownOptions ?? {}
        
        const existingInput = bundlerOptions.input
        if (typeof existingInput === 'string') {
          bundlerOptions.input = [existingInput, simHtml]
        } else if (Array.isArray(existingInput)) {
          bundlerOptions.input = [...existingInput, simHtml]
        } else {
          bundlerOptions.input = {
            ...existingInput,
            sim: simHtml,
          }
        }
      },
    },
  ],
})
