import { defineConfig, devices } from '@playwright/test';

const API_URL = 'http://localhost:3000';
const CLIENT_URL = 'http://localhost:5173';

export default defineConfig({
  testDir: './e2e',
  // Every test shares one E2E API and database, and reservation tests reset it, so run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: CLIENT_URL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      // Express API backed by an in-memory MongoDB seeded with E2E data, never the .env database.
      command: 'npm run e2e:server',
      cwd: '..',
      url: `${API_URL}/api/v1/health`,
      // Never reuse whatever is on :3000, since it could be a dev server on the real database.
      reuseExistingServer: false,
      // The first run downloads the MongoDB binary.
      timeout: 180_000,
      stdout: 'pipe',
    },
    {
      // Vite proxies /api/v1 to the API above (see vite.config.ts). VITE_DEV_AUTH makes the
      // client get tokens from the E2E server, so a dev server started without it can't be reused.
      command: 'npm run dev -- --port 5173 --strictPort',
      url: CLIENT_URL,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { VITE_DEV_AUTH: 'true' },
    },
  ],
});
