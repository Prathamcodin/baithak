// Browser tests: `npm run test:browser`. They click through a whole meeting in Chromium against a test
// server with its own throwaway data (test/browser/server.js), never the data/ folder.
const { defineConfig, devices } = require('@playwright/test');
const { PORTS } = require('./test/browser/config.js');

module.exports = defineConfig({
  testDir: 'test/browser',
  testMatch: '*.spec.js',
  fullyParallel: false, // the tests share one test server and reset its ledger, so they run one at a time
  workers: 1,
  timeout: 45000,
  expect: { timeout: 8000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORTS.app}`,
    serviceWorkers: 'block', // the offline copy is tested by hand; here every test loads the current files
    locale: 'en-IN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node test/browser/server.js',
    url: `http://127.0.0.1:${PORTS.control}/ready`,
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
