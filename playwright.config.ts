import { defineConfig } from '@playwright/test';

// Browser tests for table pagination. They need a locally installed Google Chrome.
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  // CI machines have few cores, and tests time out when they have to share them.
  workers: process.env.CI ? 2 : 6,
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:4317',
    channel: 'chrome',
    viewport: { width: 1400, height: 1000 },
    // The print settings help would stop every export until it is confirmed.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4317', localStorage: [{ name: 'MD_PRINT_HELP_HIDDEN', value: 'true' }] }] },
  },
  webServer: [
    {
      command: 'pnpm exec vite --host 127.0.0.1 --port 4317 --strictPort',
      url: 'http://127.0.0.1:4317',
      reuseExistingServer: false,
    },
    // The finished build, for what only it has: working without a connection.
    {
      command: 'pnpm build && pnpm preview --host 127.0.0.1 --port 4318 --strictPort',
      url: 'http://127.0.0.1:4318',
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
