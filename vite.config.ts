import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Use relative base path so assets load properly on GitHub Pages subpaths (e.g. username.github.io/SnowVR/)
  base: '/SnowVR/',
  server: {
    port: 5174,
    host: true,
  },
  test: {
    setupFiles: ['tests/breathe.ts'],
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
})
