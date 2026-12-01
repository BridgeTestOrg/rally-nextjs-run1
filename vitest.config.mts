import path from 'node:path'
import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  resolve: {
    alias: {
      // Server modules start with `import 'server-only'`. Point it at the
      // package's no-op file by absolute path (bypassing its `exports` map)
      // so unit tests can import them.
      'server-only': path.resolve('node_modules/server-only/empty.js'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    // Every unit test runs in UTC, so a court-local result never leans on the
    // machine's zone.
    env: { TZ: 'UTC' },
    // Playwright specs live in e2e/ and run via `npm run test:e2e`, not Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
})
