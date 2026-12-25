import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import type { Options } from './tests/e2e/fixtures';

// npm run test:e2e builds both apps, starts them on a database made and seeded for this run,
// and uses them in a browser. with E2E_URL it uses an installation that is already running
// instead, and leaves a few accounts behind in it.
const { E2E_URL, E2E_WEB_PORT = '4332', E2E_API_PORT = '4333' } = process.env;
const web = E2E_URL ?? `http://localhost:${E2E_WEB_PORT}`;
const api = E2E_URL ?? `http://localhost:${E2E_API_PORT}`;

const logs = join(tmpdir(), `workra-e2e-${E2E_WEB_PORT}`);
if (!E2E_URL) process.env.E2E_LOGS = logs;

// the front page is a walk only where there is a graphics chip, otherwise it is still pictures.
// chrome without a window has to be told to use the one of a mac
const chip = process.platform === 'darwin' ? { launchOptions: { args: ['--use-angle=metal'] } } : {};

export default defineConfig<object, Options>({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  globalTeardown: './tests/e2e/logs.ts',
  use: {
    baseURL: web,
    api,
    // caddy signs its own certificate for localhost.
    ignoreHTTPSErrors: Boolean(E2E_URL),
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 }, ...chip },
    },
    { name: 'phone', use: { ...devices['Pixel 7'], ...chip } },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 860 } },
    },
    {
      name: 'safari',
      use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 860 } },
    },
    { name: 'iphone', use: devices['iPhone 15'] },
  ],
  webServer: E2E_URL
    ? undefined
    : [
        {
          name: 'api',
          cwd: 'apps/api',
          command: `npm run build && npx tsx scripts/demo.ts npm start > "${logs}-api.log" 2>&1`,
          url: `${api}/api/v1/health`,
          env: {
            PORT: E2E_API_PORT,
            WEB_ORIGIN: web,
            // tests say where they come from, so they don't use up each other's limits.
            TRUST_PROXY: '1',
            ANTHROPIC_API_KEY: '',
          },
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
        },
        {
          name: 'web',
          cwd: 'apps/web',
          command: `npm run build && npm start -- --port ${E2E_WEB_PORT} > "${logs}-web.log" 2>&1`,
          url: `${web}/login`,
          timeout: 180_000,
          env: { NEXT_PUBLIC_API_URL: api },
        },
      ],
});
