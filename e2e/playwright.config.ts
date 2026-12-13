import { defineConfig } from '@playwright/test';

// Browser: the locally installed Google Chrome by default (the paper used
// Chrome 159.0.8154.58). Set PW_CHANNEL=chromium to use Playwright's bundled
// Chromium instead (`npx playwright install chromium` first), e.g. on CI.
const channel = process.env.PW_CHANNEL ?? 'chrome';

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  // Routing runs are timing-sensitive; one worker keeps runs independent.
  workers: Number(process.env.PW_WORKERS ?? 1),
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  reporter: [
    ['list'],
    ['json', { outputFile: 'test-results/report.json' }],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    channel: channel === 'chromium' ? undefined : channel,
    headless: true,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'e1-routing', testMatch: /e1-.*\.spec\.ts/ },
    { name: 'e2-e3-tokens', testMatch: /e2-.*\.spec\.ts/ },
    { name: 'baselines', testMatch: /baseline-.*\.spec\.ts/ },
  ],
  webServer: [
    {
      // Five origins: shell :4200, micro-frontends :4301-4304 (see scripts/serve-e1.mjs)
      command: 'node scripts/serve-e1.mjs',
      url: 'http://127.0.0.1:4200/home',
      reuseExistingServer: !process.env.CI,
      stdout: 'ignore',
    },
    {
      // 02-lit-web-components (Lit 3.3.3, bare module imports need Vite)
      command: 'npm --prefix ../02-lit-web-components run dev -- --port 5173 --strictPort --host 127.0.0.1',
      url: 'http://127.0.0.1:5173/',
      reuseExistingServer: !process.env.CI,
      stdout: 'ignore',
    },
  ],
});
