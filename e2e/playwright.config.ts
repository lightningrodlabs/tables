import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_UI_PORT ?? 5611);

// The real UI from Vite, a real conductor from tryorama (started by each spec),
// and a stub of Moss in the page (lib/weave-kit). Run inside `nix develop`.
export default defineConfig({
  testDir: './specs',
  outputDir: './__results__',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  timeout: 120_000,
  expect: { timeout: 20_000 },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1280, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx vite --config ../e2e/vite.config.ts',
    cwd: '../ui',
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
