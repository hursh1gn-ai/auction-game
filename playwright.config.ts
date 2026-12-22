import { defineConfig, devices } from '@playwright/test';
import { url } from './tests/e2e/environment.ts';

const executablePath = process.env['PLAYWRIGHT_EXECUTABLE_PATH'];

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  use: {
    baseURL: url,
    trace: 'retain-on-failure',
    // Set this to use an already installed Chrome instead of Playwright's own download.
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node --env-file-if-exists=.env tests/e2e/server.ts',
    url: `${url}/api/health`,
    reuseExistingServer: false,
    // Shows the server's warnings and errors next to the failed tests.
    stdout: 'pipe',
    // Gives the server time to remove its database.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
});
