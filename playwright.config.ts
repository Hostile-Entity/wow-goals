import { defineConfig, devices } from "@playwright/test";

const workers = 4;
const firstPort = Number(process.env.PLAYWRIGHT_PORT ?? 4173);
const appUrl = (index: number) => `http://127.0.0.1:${firstPort + index}/wow-goals/`;

// Some tests simulate an outage or update on the server, so each worker needs its own.
const workerIndex = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
if (workerIndex >= workers)
  throw new Error(`There are only ${workers} test servers. To use more workers, raise "workers" in playwright.config.ts.`);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers,
  timeout: 30000,
  expect: { timeout: 8000 },
  use: {
    baseURL: appUrl(workerIndex),
    // Recording every test is slow. To debug a failure, add --trace=retain-on-failure.
    trace: "off",
    serviceWorkers: "allow",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: Array.from({ length: workers }, (_, index) => ({
    command: "node tests/serve-production.mjs",
    env: { PORT: String(firstPort + index) },
    url: appUrl(index),
    reuseExistingServer: false,
  })),
});
