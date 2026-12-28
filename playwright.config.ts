import { defineConfig } from "@playwright/test";
import { PHONE_VIEWPORT } from "./scripts/screenshot.ts";

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.e2e.ts",
  outputDir: ".e2e-results",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    viewport: PHONE_VIEWPORT,
    locale: "ja-JP",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "app",
      testIgnore: "**/demo.e2e.ts",
      use: { baseURL: process.env.E2E_BASE_URL },
    },
    {
      name: "demo",
      testIgnore: "**/access.e2e.ts",
      use: { baseURL: process.env.E2E_DEMO_URL },
    },
  ],
});
