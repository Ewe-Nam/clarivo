import { defineConfig, devices } from "@playwright/test";

// CI sets TEST_SUPABASE_URL to the real Supabase stack. Without it, a stand-in is started (tests/e2e/supabase-stand-in.ts).
const real = process.env.TEST_SUPABASE_URL;
const supabaseUrl = real ?? "http://127.0.0.1:54391";
const app = "http://localhost:3100";
process.env.TEST_MAIL_URL ??= supabaseUrl;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: 4,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: app,
    trace: "retain-on-failure",
    // Uses the Edge already on a Windows computer, so nothing has to be downloaded.
    channel: process.env.CI ? undefined : "msedge",
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
    { name: "small phone", testMatch: /screens/, use: { ...devices["Pixel 7"], viewport: { width: 360, height: 640 } } },
    { name: "desktop", testMatch: /screens/, use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: [
    ...(real ? [] : [{ command: "node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON tests/e2e/supabase-stand-in.ts", url: `${supabaseUrl}/health`, timeout: 60_000, gracefulShutdown: { signal: "SIGTERM" as const, timeout: 5_000 } }]),
    {
      command: "npm run build && npm run start -- -p 3100",
      url: app,
      timeout: 120_000,
      env: { NEXT_PUBLIC_SUPABASE_URL: supabaseUrl, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.TEST_SUPABASE_KEY ?? "sb_publishable_stand_in", NEXT_TELEMETRY_DISABLED: "1" },
    },
  ],
});
