import { defineConfig, devices } from '@playwright/test';

// Runs e2e/live against the deployed site; starts no local servers.
//   LIVE_PASSWORD=... npx playwright test -c playwright.live.config.ts
const LIVE_BASE_URL = process.env.LIVE_BASE_URL ?? 'https://campushub-client-gg15.onrender.com';

export default defineConfig({
  testDir: './e2e/live',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // A free-tier API that has been idle needs up to about a minute to start.
  timeout: 180_000,
  // No traces or HTML report: they record typed values, and this run types a real password.
  reporter: [['list'], ['./e2e/live/results-reporter.ts']],
  use: {
    baseURL: LIVE_BASE_URL,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
