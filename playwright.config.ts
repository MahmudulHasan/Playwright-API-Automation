import { defineConfig } from '@playwright/test';
import 'dotenv/config'; // loads variables from .env into process.env

/**
 * Playwright configuration for API-only testing.
 *
 * Key idea: Playwright's `request` fixture is an HTTP client (APIRequestContext).
 * Everything under `use` below configures that client for every test, so the
 * tests themselves only have to say "GET /api/jokes" instead of the full URL.
 *
 * Docs: https://playwright.dev/docs/api-testing
 */
export default defineConfig({
  testDir: './tests',

  // API tests are independent and fast, so run them in parallel.
  fullyParallel: true,

  // Fail the CI build if someone accidentally commits `test.only`.
  forbidOnly: !!process.env.CI,

  // This is a live, shared deployment: retry once on CI to absorb network blips.
  retries: process.env.CI ? 1 : 0,

  // Keep load on the real site modest.
  workers: process.env.CI ? 2 : 4,

  timeout: 30_000,
  expect: { timeout: 5_000 },

  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['junit', { outputFile: 'test-results/junit.xml' }],
  ],

  use: {
    // Every request(…) path is resolved against this.
    baseURL: process.env.BASE_URL ?? 'https://laughter-master.vercel.app',

    // Sent on every request made by the `request` fixture.
    extraHTTPHeaders: {
      Accept: 'application/json',
    },

    // Records request/response details for failed tests (open with `npx playwright show-trace`).
    trace: 'retain-on-failure',
  },

  // No browsers needed: these projects only use the `request` fixture.
  projects: [
    {
      name: 'api',
      testMatch: /.*\.spec\.ts/,
    },
  ],
});
