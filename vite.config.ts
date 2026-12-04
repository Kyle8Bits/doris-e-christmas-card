import { defineConfig } from 'vite'
import type { PluginOption } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { visualizer } from 'rollup-plugin-visualizer'

const plugins: PluginOption[] = [react(), tailwindcss()]

if (process.env.ANALYZE) {
  plugins.push(
    visualizer({ filename: 'dist/stats.html', gzipSize: true, brotliSize: true }),
  )
}

export default defineConfig({
  plugins,
  server: {
    host: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
})
