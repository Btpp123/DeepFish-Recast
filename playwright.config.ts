import { defineConfig, devices } from '@playwright/test';

const edge = {
  ...devices['Desktop Chrome'],
  channel: 'msedge',
};

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...edge, viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'tablet',
      use: { ...edge, viewport: { width: 1024, height: 768 } },
    },
    {
      name: 'mobile',
      use: { ...edge, viewport: { width: 375, height: 667 } },
    },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
