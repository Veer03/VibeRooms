import { defineConfig } from '@playwright/test';

const serverPort = 4100;
const clientPort = 5174;
const serverUrl = `http://localhost:${serverPort}`;
const clientUrl = `http://localhost:${clientPort}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: clientUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
      : undefined,
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    {
      command: 'npx tsx e2e/harness.ts',
      url: `${serverUrl}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        E2E_SERVER_PORT: String(serverPort),
        E2E_CLIENT_ORIGIN: clientUrl,
        SUPABASE_URL: '',
        SUPABASE_ANON_KEY: '',
        SUPABASE_SERVICE_KEY: '',
      },
    },
    {
      command: `npm run dev -w @viberooms/client -- --port ${clientPort} --strictPort`,
      url: clientUrl,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        VITE_SERVER_URL: serverUrl,
      },
    },
  ],
});
