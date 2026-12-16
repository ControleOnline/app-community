// Screen smokes: one spec per Manager screen, run against a published URL (dev or staging).
// No mocks, no build: the browser opens BASE_URL and logs in with the test user.
// Run one screen: `node smoke/run.cjs marketplace-integration --project=desktop`.
// Usage and rules: https://github.com/ControleOnline/app-community/wiki/Smokes-por-tela
const path = require('path');
const {defineConfig, devices} = require('playwright/test');
const {resolveBaseUrl, resultsDir, authStatePath} = require('./support/env.cjs');

const baseURL = resolveBaseUrl();

module.exports = defineConfig({
  testDir: path.join(__dirname, 'screens'),
  testMatch: ['**/*.smoke.cjs'],
  outputDir: path.join(resultsDir, 'test-results'),
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90000,
  expect: {timeout: 20000},
  reporter: [
    [process.env.CI ? 'line' : 'list'],
    ['json', {outputFile: path.join(resultsDir, 'report.json')}],
  ],
  globalSetup: require.resolve('./support/global-setup.cjs'),
  use: {
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    storageState: authStatePath,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'desktop',
      use: {...devices['Desktop Chrome'], viewport: {width: 1440, height: 900}},
    },
    {
      name: 'mobile',
      use: {...devices['Pixel 7']},
    },
  ],
});
