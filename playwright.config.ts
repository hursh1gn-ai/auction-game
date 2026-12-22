import { defineConfig, devices } from '@playwright/test';

const port = 4100;
const executablePath = process.env['PLAYWRIGHT_EXECUTABLE_PATH'];

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: Boolean(process.env['CI']),
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
    // Set this to use an already installed Chrome instead of Playwright's own download.
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // Runs the real server with the built web app, as in production.
    command: 'node --env-file-if-exists=.env apps/server/src/index.ts',
    env: { PORT: String(port), LOG_LEVEL: 'warn' },
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: false,
  },
});
