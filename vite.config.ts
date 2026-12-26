import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // Use relative base path so assets load properly on GitHub Pages subpaths (e.g. username.github.io/SnowVR/)
  base: '/SnowVR/',
  server: {
    port: 5174,
    // This computer only: a dev server open to the network can be attacked through it.
    // A Quest reaches it over USB with `adb reverse` (docs/DEVICE_TESTING.md).
    host: '127.0.0.1',
  },
  test: {
    setupFiles: ['tests/breathe.ts'],
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
})
