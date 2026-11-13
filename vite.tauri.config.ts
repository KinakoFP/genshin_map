import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Renderer-only build for the Tauri shell (the Electron build keeps using
// electron.vite.config.ts). Same sources, same React app.
export default defineConfig({
  root: resolve('src/renderer'),
  resolve: { alias: { '@renderer': resolve('src/renderer/src') } },
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { outDir: resolve('dist-tauri'), emptyOutDir: true, target: 'es2022' }
})
