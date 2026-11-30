import { defineConfig } from "@playwright/test";

// Browser tests. Run `npm run test:e2e` after a build made with
// NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54398 (the mock in e2e/mock-supabase.mjs).
const port = Number(process.env.E2E_PORT || 3200);
// The CMS import needs a server key to create accounts, so its tests get their own server with the mock's key
// (e2e/mock-import.mjs; not a real key). Every other test runs without one, as before.
const importPort = port + 1;

export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    // the page's short fade-ins would otherwise be caught half-way by contrast checks and quick clicks
    reducedMotion: "reduce",
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {},
  },
  projects: [
    { name: "site", testIgnore: /cms-import\.spec\.ts/ },
    { name: "import", testMatch: /cms-import\.spec\.ts/, use: { baseURL: `http://127.0.0.1:${importPort}` } },
  ],
  webServer: [
    { command: "node e2e/mock-supabase.mjs", port: 54398, reuseExistingServer: true },
    { command: `npx next start -p ${port}`, port, reuseExistingServer: true, timeout: 60_000 },
    { command: `npx next start -p ${importPort}`, port: importPort, reuseExistingServer: true, timeout: 60_000, env: { SUPABASE_SERVICE_ROLE_KEY: "e2e-service-key" } },
  ],
});
